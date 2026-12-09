import { redirect } from "next/navigation";

/** The old per-project home. The project's story now opens straight on its guided questions. */
export default function OldProjectHome() {
  redirect("/start");
}
