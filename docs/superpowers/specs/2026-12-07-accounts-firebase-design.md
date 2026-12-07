# Individual accounts and Firestore

**Why:** today anyone with the URL can read answer keys and delete content.

**Decided with the owner:** individual sign-ins, Firebase as the database, teachers = an approved email list.

**Builder's calls**
- Firebase Authentication (Google, email/password); an HTTP-only session cookie, so existing requests need no changes.
- Teacher = email in `TEACHER_EMAILS` **and** verified by Firebase. Everyone else is a student. Checked on every request.
- Documents, quizzes and attempts have an owner. Demo reader and library chapters are shared.
- Only teachers upload or delete documents. Only a quiz's owner sees its answer key or changes it.
- Any signed-in user with a quiz's link can take it. Results: the person who took it, or the quiz's owner.
- Firestore replaces Upstash behind the existing `KV` interface; clients get no direct database access.
- `/early` stays open.

**Approaches considered:** ID token on every request (every fetch and the XHR upload would change) vs session cookie (picked).
A test-only login bypass vs the Firebase emulator (picked: no backdoor in production code).

**Not included:** classes/assignments, importing existing data, a student's list of teacher quizzes they took.
