import { describe, expect, it } from "vitest";
import { avcRecord, nalUnits, spsInterlaced, wholeFirstPacket } from "@/lib/edit/browser/decoder";

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((b) => parseInt(b, 16)));

// avcC records from 1-second clips of ffmpeg's test pattern, made with libx264 (no footage).
const X264 = {
  highInterlaced: "01640015ffe1001867640015acd941410fcb808800001f4800075300f8a14cb001000668fba3cb22c0fdf8f800",
  highProgressive: "0164000dffe100176764000dacd94141fb011000003e90000ea600f142996001000668ebe3cb22c0fdf8f800",
  mainInterlaced: "014d4015ffe10017674d4015eca0a087e5c04400000fa40003a9807c50a65801000568fba3cb20",
};

/** An SPS written field by field from the H.264 spec, with emulation prevention, as a decoder would get it. */
function sps(o: { profile: 77 | 100; interlaced: boolean; scaling?: boolean; poc?: 0 | 1 | 2; widthMbs?: number }): Uint8Array {
  const bits: number[] = [];
  const u = (v: number, n: number) => { for (let k = n - 1; k >= 0; k--) bits.push(Math.floor(v / 2 ** k) % 2); };
  const ue = (v: number) => { const n = Math.floor(Math.log2(v + 1)); u(0, n); u(v + 1, n + 1); };
  const se = (v: number) => ue(v <= 0 ? -2 * v : 2 * v - 1);
  u(o.profile, 8); u(0, 8); u(40, 8); ue(0);
  if (o.profile === 100) {
    ue(1); ue(0); ue(0); u(0, 1); u(o.scaling ? 1 : 0, 1);
    if (o.scaling) for (let i = 0; i < 8; i++) { u(i % 2, 1); if (i % 2) for (let j = 0; j < (i < 6 ? 16 : 64); j++) se(j === 0 ? 8 : 1); }
  }
  ue(0);
  ue(o.poc ?? 0);
  if ((o.poc ?? 0) === 0) ue(2);
  else if (o.poc === 1) { u(0, 1); se(-3); se(2); ue(2); se(1); se(-1); }
  ue(4); u(0, 1); ue((o.widthMbs ?? 120) - 1); ue(33);
  u(o.interlaced ? 0 : 1, 1);
  if (o.interlaced) u(1, 1);
  u(1, 1); u(0, 1); u(0, 1); u(1, 1);
  while (bits.length % 8) bits.push(0);
  const out = [0x67];
  for (let i = 0, zeros = 0; i < bits.length; i += 8) {
    const b = parseInt(bits.slice(i, i + 8).join(""), 2);
    if (zeros >= 2 && b <= 3) { out.push(3); zeros = 0; }
    out.push(b);
    zeros = b === 0 ? zeros + 1 : 0;
  }
  return Uint8Array.from(out);
}

const nal = (type: number, size: number) => Uint8Array.from([type === 9 ? 0x09 : 0x60 | type, ...Array.from({ length: size - 1 }, (_, i) => (i * 7 + type) % 251 + 1)]);
function packet(units: Uint8Array[], lengthSize = 4): Uint8Array {
  const out: number[] = [];
  for (const n of units) {
    for (let k = lengthSize - 1; k >= 0; k--) out.push(Math.floor(n.length / 256 ** k) % 256);
    out.push(...n);
  }
  return Uint8Array.from(out);
}
const types = (data: Uint8Array, lengthSize = 4) => nalUnits(data, lengthSize).map(([start]) => data[start] & 31);

describe("Chrome's decoder for interlaced H.264", () => {
  it("reads the NAL length size and the SPS from an MP4's avcC record", () => {
    const r = avcRecord(hex(X264.highInterlaced))!;
    expect(r.lengthSize).toBe(4);
    expect(r.sps[0] & 31).toBe(7);
    expect(r.sps.length).toBe(0x18);
    expect(avcRecord(new Uint8Array([0, 1, 2]))).toBeNull();
  });

  it("tells interlaced from progressive in x264's own headers", () => {
    expect(spsInterlaced(avcRecord(hex(X264.highInterlaced))!.sps)).toBe(true);
    expect(spsInterlaced(avcRecord(hex(X264.mainInterlaced))!.sps)).toBe(true);
    expect(spsInterlaced(avcRecord(hex(X264.highProgressive))!.sps)).toBe(false);
  });

  it("reads past scaling lists, every picture order type and emulation prevention bytes", () => {
    for (const profile of [77, 100] as const) {
      for (const poc of [0, 1, 2] as const) {
        for (const interlaced of [true, false]) {
          for (const widthMbs of [120, 2 ** 28]) {
            const s = sps({ profile, interlaced, poc, widthMbs, scaling: profile === 100 });
            if (widthMbs > 120) expect(s.some((b, i) => b === 3 && s[i - 1] === 0 && s[i - 2] === 0)).toBe(true);
            expect(spsInterlaced(s), `${profile} poc ${poc} ${widthMbs}`).toBe(interlaced);
          }
        }
      }
    }
    expect(spsInterlaced(Uint8Array.from([0x67, 100]))).toBeNull();
  });

  it("keeps both fields of the first packet, where mediabunny stops at the second delimiter", () => {
    // AUD, SEI, IDR slice, then the second field: AUD, SEI, slice.
    const p = packet([nal(9, 2), nal(6, 12), nal(5, 300), nal(9, 2), nal(6, 9), nal(1, 120)]);
    expect(wholeFirstPacket(p, 4)).toEqual(p);
  });

  it("still drops what comes before the first delimiter, and NAL types 20 to 31", () => {
    const p = packet([nal(6, 12), nal(9, 2), nal(7, 20), nal(5, 300), nal(20, 30), nal(9, 2), nal(1, 120), nal(31, 5)]);
    expect(types(wholeFirstPacket(p, 4))).toEqual([9, 7, 5, 9, 1]);
    const short = packet([nal(6, 12), nal(9, 2), nal(5, 300), nal(24, 8)], 2);
    expect(types(wholeFirstPacket(short, 2), 2)).toEqual([9, 5]);
  });

  it("stops reading a packet at a length that runs past its end", () => {
    const p = packet([nal(9, 2), nal(5, 50)]);
    const cut = p.subarray(0, p.length - 10);
    expect(types(cut)).toEqual([9]);
  });
});
