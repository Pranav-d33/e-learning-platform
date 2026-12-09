"use client";

import { Play } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { errorText, useAction } from "@/lib/client/hooks";
import { startQuiz } from "@/lib/client/quiz";
import { STAY } from "@/lib/client/state";

/** Where a teacher's shared link lands. Starting needs a click, so opening the link doesn't create attempts. */
export function TakeQuiz({ id }: { id: string }) {
  const router = useRouter();
  const action = useAction<"start">();
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-3xl border border-line bg-surface p-8 text-center shadow-soft">
      <h1 className="font-display text-2xl font-semibold">Your teacher shared a quiz</h1>
      <Button
        size="lg"
        loading={action.busy === "start"}
        icon={<Play weight="fill" className="size-5" />}
        onClick={() =>
          action.run("start", async () => {
            router.replace(`/tutor/quiz/${await startQuiz(id)}`);
            return STAY;
          })
        }
      >
        Start quiz
      </Button>
      {action.failure && <Notice tone="bad">{errorText(action.failure.error, "Couldn't start the quiz.")}</Notice>}
    </div>
  );
}
