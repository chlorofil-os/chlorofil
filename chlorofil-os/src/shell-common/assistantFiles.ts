/**
 * The assistant's attachments; a released file goes only when no current card or undo snapshot
 * holds it.
 */
import { orphanBlobIds, removeBlobs } from "@/core/blobs";
import type { BlobsApi } from "@/core/browser/blobs";
import type { Boot } from "./bootParts";

export function assistantFiles(boot: Boot, current: () => BlobsApi | undefined) {
  return {
    attachments: () => current()?.attachments?.(),
    releaseFiles: (ids: readonly string[]) => {
      if (!ids.length) return;
      removeBlobs(
        current(),
        orphanBlobIds(ids, boot.store.getState().tree, boot.audit.getEntries()),
      );
    },
  };
}
