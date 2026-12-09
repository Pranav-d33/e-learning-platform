import type { Metadata } from "next";
import { Suspense } from "react";
import { TakeQuiz } from "@/components/tutor/take-quiz";
import { Skeleton } from "@/components/ui/spinner";

export const metadata: Metadata = { title: "Quiz" };

export default function TakeQuizPage({ params }: PageProps<"/tutor/take/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
      {params.then(({ id }) => (
        <TakeQuiz id={id} />
      ))}
    </Suspense>
  );
}
