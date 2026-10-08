import { Suspense } from "react";
import { signOutAction } from "@/app/actions";
import { Loading } from "@/components/Loading";
import { ProfileScreen } from "@/components/ProfileScreen";
import { requireSession } from "@/lib/auth";
import { toViewer } from "@/lib/feed";
import { BEATS } from "@/lib/types";
import { updateProfileAction } from "./actions";

async function Profile() {
  const { viewer } = await requireSession();
  return (
    <ProfileScreen
      view={{ viewer: toViewer(viewer), email: viewer.email, name: viewer.name, beats: viewer.beats, allBeats: BEATS }}
      onSave={updateProfileAction}
      onSignOut={signOutAction}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Profile />
    </Suspense>
  );
}
