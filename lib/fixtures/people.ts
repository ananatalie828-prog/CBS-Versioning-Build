// FAKE demo users. Emails use example.com.
import type { Profile } from "../types";

export const DEMO_PEOPLE: Profile[] = [
  { id: "00000000-0000-4000-8000-000000000001", email: "riley.msj@example.com", name: "Riley Park", role: "msj", beats: ["crime", "courts"] },
  { id: "00000000-0000-4000-8000-000000000002", email: "jordan.msj@example.com", name: "Jordan Lee", role: "msj", beats: ["features", "sports"] },
  { id: "00000000-0000-4000-8000-000000000003", email: "casey.msj@example.com", name: "Casey Morgan", role: "msj", beats: ["weather", "transportation"] },
  { id: "00000000-0000-4000-8000-000000000006", email: "taylor.msj@example.com", name: "Taylor Brooks", role: "msj", beats: ["politics", "education"] },
  { id: "00000000-0000-4000-8000-000000000007", email: "morgan.msj@example.com", name: "Morgan Diaz", role: "msj", beats: ["health", "business"] },
  { id: "00000000-0000-4000-8000-000000000004", email: "sam.social@example.com", name: "Sam Rivera", role: "social", beats: [] },
  { id: "00000000-0000-4000-8000-000000000005", email: "alex.admin@example.com", name: "Alex Kim", role: "admin", beats: [] },
];
