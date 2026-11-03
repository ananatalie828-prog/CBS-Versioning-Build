import { notFound } from "next/navigation";
import { Suspense } from "react";
import { pieceAction } from "@/app/write/actions";
import { Loading } from "@/components/Loading";
import { PieceScreen } from "@/components/PieceScreen";
import { requireSession } from "@/lib/auth";
import { buildPieceView } from "@/lib/feed";

async function Piece({ params }: { params: Promise<{ id: string; piece: string }> }) {
  const { repo } = await requireSession();
  const { id, piece } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const view = await buildPieceView(repo, id, piece);
  if (!view) notFound();
  return <PieceScreen view={view} onDraft={pieceAction} />;
}

export default function PiecePage({ params }: PageProps<"/story/[id]/make/[piece]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Piece params={params} />
    </Suspense>
  );
}
