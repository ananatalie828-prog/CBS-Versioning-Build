import { notFound } from "next/navigation";
import { Suspense } from "react";
import { pieceAction } from "@/app/write/actions";
import { Loading } from "@/components/Loading";
import { PieceRoute } from "@/components/PieceRoute";
import { MAX_SCRIPT_CHARS, aiConfigured } from "@/lib/ai";
import { pieceById } from "@/lib/pieces";

async function Piece({ params }: { params: Promise<{ piece: string }> }) {
  const { piece } = await params;
  if (!pieceById(piece)) notFound();
  return <PieceRoute pieceId={piece} aiEnabled={aiConfigured()} maxChars={MAX_SCRIPT_CHARS} onDraft={pieceAction} />;
}

export default function PiecePage({ params }: PageProps<"/version/make/[piece]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Piece params={params} />
    </Suspense>
  );
}

// AI drafts can take ~35s on long scripts; allow up to 2 minutes.
export const maxDuration = 120;
