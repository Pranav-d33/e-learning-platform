"use client";

import { useState } from "react";
import { useUser } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { api } from "@/lib/client/api";
import { errorText, useAction } from "@/lib/client/hooks";
import { STAY } from "@/lib/client/state";

export function Account() {
  const user = useUser();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const deleting = useAction<"delete">();
  const matches = typed.trim().toLowerCase() === user.email.toLowerCase();

  const remove = () =>
    deleting.run("delete", async () => {
      await api("/api/account", { method: "DELETE", json: { email: typed } });
      window.location.replace("/"); // a full load, so nothing of the deleted account stays in memory
      return STAY;
    });

  const close = () => {
    setConfirming(false);
    setTyped("");
    deleting.reset();
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Your account</h1>
      <p className="text-ink-2">
        {user.email} · {user.role === "teacher" ? "Teacher" : "Student"}
      </p>
      <section className="space-y-3 rounded-2xl border border-bad/30 bg-surface p-5 shadow-soft">
        <h2 className="font-display text-xl font-semibold">Delete your account</h2>
        <p className="text-sm text-ink-2">
          This permanently removes your sign-in, your uploads, your quizzes (including other people&apos;s answers to them) and your own
          quiz answers and results. It can&apos;t be undone.
        </p>
        <Button variant="danger" onClick={() => setConfirming(true)}>
          Delete account
        </Button>
      </section>
      <Dialog
        open={confirming}
        onClose={close}
        title="Delete your account for good?"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Keep it
            </Button>
            <Button variant="danger" disabled={!matches} loading={deleting.busy === "delete"} onClick={remove}>
              Delete everything
            </Button>
          </>
        }
      >
        <Field label={`Type ${user.email} to confirm`} htmlFor="delete-confirm">
          <Input id="delete-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
        {deleting.failure && (
          <Notice tone="bad" className="mt-3">
            {errorText(deleting.failure.error, "Couldn't delete the account. Please try again.")}
          </Notice>
        )}
      </Dialog>
    </div>
  );
}
