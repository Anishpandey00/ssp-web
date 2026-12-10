# How we used AI tools

This is the evidence behind the "How We Used AI Tools" slide in the final
presentation. It was collected on 26 Nov 2026 from the project computer.

There are two kinds of AI in this project:

- **Inside the app:** the study assistant (AI study plan and Today's focus)
  runs on Ollama with `qwen2.5:7b` on our own computer. Its prompts are in
  `services/ai-service/study-plan.js` and `services/ai-service/study-tips.js`.
- **To build the project:** Claude Code and Claude Cowork, AI assistants we
  used to write code, documents and slides.

## Sources

| Source | What it contains |
|---|---|
| Claude Code transcripts for this project | 30 sessions, 200 prompts we typed, 4 Jun – 26 Nov 2026 |
| Claude Cowork session, 27 May 2026 | 2 prompts: a polished deck and a database / ER diagram, made from our uploaded project document |
| Git history (`main`, and the backup branch kept before co-author lines were removed) | 37 commits on `main`, all from one account (two names, same e-mail) |
| Software Engineering project document (`Smart Study Planner.project.pptx`, on disk since 27 May) | Requirements, use case, architecture, sequence, context and ER diagrams |
| First version of the app (separate folder, created 1 Jun) | React + Express app from before the first Claude Code session |

Codex session files on the computer are copies of Claude sessions imported on
25 Nov, not separate work.

## Commits on main

- **27 of 37** were made in Claude Code sessions: the session ran `git commit`,
  or the commit names Claude as co-author (18 have the co-author line).
- **10 of 37** have no AI record:

| Date | Commit | How it was made |
|---|---|---|
| 12 Jun | Add files via upload | GitHub web upload |
| 2 Oct | Dockerize backend and PostgreSQL separately and include project documents | Local commit |
| 2 Oct | Merge GitHub upload history with complete Dockerized project | Local commit |
| 8 Oct | Add GitHub Actions workflow for Azure container deployment | GitHub web upload |
| 15 Oct | Refresh project entry page and Docker configuration | GitHub web upload |
| 15 Oct | Refresh navigation and add shared icons | GitHub web upload |
| 15 Oct | Refresh welcome, login, and signup pages | GitHub web upload |
| 15 Oct | Apply the refreshed project design | GitHub web upload |
| 16 Oct | Organize project and prepare three-container Azure demo | `scripts/publish-project.py`; no record of who wrote the script |
| 16 Oct | Merge existing GitHub updates with organized Azure demo | `scripts/publish-project.py` |

## What AI tools did

| Area | Work |
|---|---|
| Requirements and design | A polished deck and the database ER diagram, made from our project document (Cowork, 27 May) |
| App code | 27 of 37 commits, e.g. the due-date rule, the microservices split and both AI features |
| DevOps | Docker networks, Azure scripts, Vercel setup, the CI/CD pipeline, smoke test and request logging |
| Testing | The 36 unit tests and the 16-step smoke test |
| Slides and documents | The guides, the RTM and RACI workbook, the reports and the slides |

## What our team did, from the prompts and commits

- **Requirements and design:** the requirements and the use case,
  architecture, sequence, context and ER diagrams in our project document,
  before any AI record. Requirements were then given to the AI, e.g.
  "REQ-8: Users can add tasks" (6 Jun).
- **App code:** the first version of the app (1 Jun) and the 10 commits above.
- **Bugs found by using the app:** sign-up not working (4 Jun), a network error
  (4 Jun), due dates like 23424 accepted (23 Oct), the app still running with
  Ollama switched off (20 Nov).
- **Platform choices:** Azure (16 Oct, logged in to the Azure CLI), three
  containers (22 Oct), free Vercel and Neon with no paid services (22 Nov:
  logged in and connected Neon).
- **Professor's feedback:** show the network in VS Code (22 Oct), questions
  about networks (23 Oct), "the website should look professional" (14 Nov).
- **Roles:** six members (19 Nov) and who does what in development and testing
  (25 Nov).
- **Slide style:** rejected the deck that looked "made by AI" and chose the
  plain format (25 Nov).
- **Working rule from 23 Oct:** "first explain and only do changes asking me".
  Every commit, merge and push was requested or approved in a prompt.

## Not found on the project computer

- Commits, prompts or files from team members other than Anish.
- Results for the 44 manual test cases (all still "Pending" in the RTM workbook).
- Who made the May project document: the file has no author metadata, and it
  lists Timalsina Sudarshan and Thapa Prayash, who are not in today's Team D.
