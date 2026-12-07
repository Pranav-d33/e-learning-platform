import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

// Draft: describes what the code does. It has not had a legal review (children's data, parental consent).
const contact = process.env.NEXT_PUBLIC_PRIVACY_CONTACT || "the person or school that runs this site";

const SECTIONS: [string, string[]][] = [
  [
    "What we keep",
    [
      "Tutor accounts: your email address and how you sign in.",
      "Teachers: the text read from PDFs you upload (the PDF file itself is not kept) and the quizzes you make.",
      "Quiz takers: your answers, scores and feedback. Whoever made the quiz can see them.",
      "A daily count of AI requests per account, and one cookie that keeps you signed in.",
      "Early learning pages need no account. Tracing progress stays in your own browser.",
    ],
  ],
  [
    "Who else handles it",
    [
      "Google Firebase stores accounts and data. The web host runs the site and keeps technical logs.",
      "When AI features are on, chapter text, questions and written answers are sent to an AI model provider.",
      "Textbook chapters are fetched from a search database (Pinecone); no personal details are sent to it.",
      "We don't show adverts or sell data.",
    ],
  ],
  [
    "Children",
    ["A child should use a tutor account only with a parent's or school's permission. Please don't type personal details into answers."],
  ],
  [
    "Deleting your data",
    ["Sign in and open Account to delete your account and its data at once. Copies in backups and server logs disappear as those expire."],
  ],
];

export default function PrivacyPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl space-y-6 px-5 py-10">
      <Link href="/" className="text-sm font-semibold text-accent-ink underline">
        Home
      </Link>
      <h1 className="font-display text-3xl font-semibold tracking-tight">Privacy</h1>
      {SECTIONS.map(([title, lines]) => (
        <section key={title} className="space-y-2">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <ul className="list-disc space-y-1 pl-5 text-ink-2">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-ink-2">Questions or requests: {contact}.</p>
    </main>
  );
}
