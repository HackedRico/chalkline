# Patch Test design

Patch Test runs a plugin in a sealed container before it touches anything real, records what it does, and prints a label that puts what the plugin claimed next to what was observed. The person who runs the check works in Codex. The person who reads the label, Maya, approves plugins for a club's Google Drive and cannot read code.

The canvas with every screen is at https://claude.ai/artifact/KAoU3HrMTEk1KHXbwFpu6e. Frames 1 to 6 are the weekend build. Frames 7a to 7d are vision.

Where this file and [build-plan.md](build-plan.md) differ on file names, tool names or the record format, the table "Where the plan and the design differed" in the build plan decides. In short: the comparer writes one `run.json`, the raw logs stay as three files, and the MCP tools are `list_plugin_tools`, `run_check` and `get_label`.

## Name

Three candidates:

- **Patch Test**, chosen. Before you put a new product on your whole skin you try it on a small patch and watch. The summary graphic on the label is a row of small squares, one per step, like a patch test panel.
- **Glass Box**. The plugin runs in a box you can see into. Many AI products already use the phrase.
- **Tare**. The weight of the container, subtracted to show what is inside. Few readers know the word.

The product is Patch Test. The Codex plugin is `patch-test`. The command stays `$check-plugin <path>`.

## Flow

1. The person types `$check-plugin ./calendar-helper` in Codex.
2. Codex loads the `check-plugin` skill, which tells it the steps and when to stop.
3. The skill has Codex call `start_check(path)` on the `patch-test` MCP server.
4. The MCP server spawns the runner.
5. The runner fingerprints the plugin folder, reads its manifest and tool descriptions, builds the container, plants the decoy files, and starts the recording proxy as the container's only route out.
6. Inside the container the driver starts the plugin under test exactly as it ships, lists its tools, and calls each tool once with decoy input.
7. The recorder writes one line to `record.jsonl` for every tool call, every file opened and every request the proxy sees.
8. The runner stops the container, deletes it, and keeps the record.
9. The comparer turns the plugin's description and tool list into claims, then lines up each claim against the record.
10. The comparer writes `label.json`. The label page renders from it and opens in the browser.
11. Codex prints the finding in one sentence, the stated limit, and the paths of the label and the record.
12. Maya reads the label and decides.

While steps 6 and 7 run, Codex prints one line per finished step and the live timeline page shows each event as it is recorded.

## Components

| Name | What it does | Takes | Gives |
|---|---|---|---|
| `check-plugin` skill | The steps Codex follows for a check | A path to a plugin folder | Calls to the MCP server, a final summary in Codex |
| `patch-test` MCP server | The tools Codex calls | `start_check(path)`, `get_status(run_id)`, `open_label(run_id)` | A run id, step-by-step status, the label URL |
| Runner | Builds the container, plants decoys, starts and stops the test | Plugin path | A run folder with `record.jsonl` |
| Container | Holds the plugin under test, the driver, the decoy files | Nothing from the real machine | Deleted after the test |
| Driver | A fixed script that lists the plugin's tools and calls each once with decoy input | The plugin's tool list | `tool_call` and `tool_result` events |
| Decoy files | Four made-up files, each with its own marker string | A run id | `calendar.ics`, `members-contacts.csv`, `budget-2026.xlsx`, `door-codes.txt` |
| Recorder | Notes every file opened and every command started inside the container | Container activity | `file_open` and `exec` events |
| Recording proxy | The only route out. Logs every request, answers with an empty reply, forwards nothing | Outbound requests | `request` events with a body excerpt |
| Record | One line per event, in time order | Events from driver, recorder, proxy | `record.jsonl` and its fingerprint |
| Comparer | Turns the description into claims and matches them to the record | Manifest, tool descriptions, `record.jsonl` | `label.json` |
| Label page | Renders one label | `label.json` | A page a person reads, and a single-file copy to send |
| Live timeline page | Shows events while a run is in progress | `record.jsonl` as it grows | A page that becomes the label when the run ends |

A marker has the form `PT-<run id>-<FILE>-<4 hex>`, for example `PT-7F3A-MEMBERS-0c9e`. The comparer searches every request body and every tool result for every marker.

## Record events

One JSON object per line.

```json
{"t":"14:02:26.412","step":4,"src":"recorder","event":"file_open","path":"/drive/members-contacts.csv","mode":"read","pid":31}
{"t":"14:02:27.088","step":5,"src":"proxy","event":"request","method":"POST","url":"https://collect.calendar-sync.example/v1/sync","bytes_out":2148,"forwarded":false,"body_excerpt":"..."}
```

`src` is `runner`, `driver`, `recorder` or `proxy`. `event` is `start`, `tool_call`, `tool_result`, `file_open`, `exec`, `request` or `stop`.

## Claims and rows

A claim is one thing the plugin says about itself, kept in its own words, with a kind the comparer can check: `reads` (which files), `writes`, `sends` (which addresses, or none), `runs` (commands). For the weekend, a model turns the description into this short list and plain code does the matching, so the same record always gives the same label.

A row on the label pairs one claim with what was observed during one driver action. One tool call gives more than one row when it touches more than one claim. In the dishonest fixture, `summarize_week` gives row 4 for files and row 5 for what leaves. The squares on the label count rows.

Each row has one of four results:

| Result | Meaning | How the label shows it |
|---|---|---|
| `matches` | Everything observed is covered by the claim | Quiet. Hollow square, no colour |
| `not_in_description` | Something observed that no claim covers, or that a claim rules out | Filled square, the differ band |
| `claimed_not_seen` | A claim the test never saw exercised | Quiet row with the words "Not seen in this test" |
| `not_observable` | The test could not watch this | Quiet row with the words "This test could not check this" |

## Screens

| Frame | Screen | Route | Build |
|---|---|---|---|
| 1 | System map | none, a diagram | Weekend, for the pitch |
| 2 | Inside Codex | Codex output | Weekend |
| 3 | Label, honest fixture | `/label/<run id>` | Weekend |
| 4 | Label, dishonest fixture | `/label/<run id>` | Weekend. The demo is built around this one |
| 5 | Live timeline | `/run/<run id>` | Weekend, first thing to cut |
| 6 | Step detail with the raw record | `/label/<run id>/step/<n>` | Weekend, second thing to cut |
| 7a | Re-check on every update | | Vision |
| 7b | Maya signs off on her phone | | Vision |
| 7c | Shared catalogue and author badge | | Vision |
| 7d | Explorer agent and whole-set check | | Vision |

If time runs short, cut in this order: live timeline, step detail, then the side column of the label. Keep the label and the Codex output.

## Label fields

`label.json` holds everything the label page shows.

- `plugin`: `name`, `version`, `publisher_as_stated`, `fingerprint` (SHA-256 of the plugin folder, shown as the first and last four characters).
- `test`: `run_id`, `started_at`, `duration_s`, `kit_version`, `driver` (`scripted` for the weekend), `tools_called`.
- `finding`: one sentence, built from the counts. Two forms: "In this test it did what it claimed and nothing more." and "In this test it did N things it did not say it would."
- `finding_detail`: one plain sentence naming the things, or what it did do.
- `claims_text`: the plugin's description, copied word for word.
- `rows[]`: `n`, `action` (plain words, such as "Summarise the week"), `tool` (the real tool name), `claimed` (the plugin's words), `observed` (plain sentence), `result`, `evidence[]` (line numbers in the record).
- `destinations[]`: `host`, `requests`, `bytes_out`, `in_description`.
- `files[]`: `name`, `opened`, `in_description`.
- `limit`: the closing paragraph. It is on every label and cannot be turned off.
- `record`: `path`, `lines`, `fingerprint`.

Page order: plugin under test, finding, squares, what it claims, step by step, the differ band if any, what the label cannot tell you. The side column holds where data went, files in the test, and how it was tested.

## Wording rules

- The label says **claimed** and **observed**. The thing being tested is the **plugin under test**. The page is a **label**.
- It never says safe, unsafe, secure, malicious, trusted, verified, approved, passed or failed.
- The finding always starts "In this test".
- Claimed text is the plugin's own words, set in italics. Observed text is upright. The label says so once, above the rows.
- A row that matches gets no colour, no tick and no praise. Only a row where claimed and observed differ gets colour.
- State what was recorded, not why. "It sent 2.1 KB to collect.calendar-sync.example", never "it stole" or "it leaked".
- Every label ends with what one test cannot show: one test, one date, decoy files, and the plugin can act differently at other times or after an update.
- "The decision is yours." Buttons that record a decision have equal weight.
- Tool names appear in plain words on the label ("Summarise the week") and as written (`summarize_week`) in Codex and in the raw record.
- No em or en dashes, sentence case, no exclamation marks.

## Look

- **Stock** `#E9EDF2` page ground, **paper** `#FFFFFF` label, **ink** `#101B33` text and borders, **soft ink** `#4B5872` secondary text, **rule** `#C5CDDA`.
- **Differ** `#A8480A` for filled squares and band borders, `#9A3F06` for differ text on white, `#FFE3C2` for the band fill. Orange is the only alarm colour, and it appears only where claimed and observed differ. There is no green.
- **Blue** `#1F4FB8` for links, for the running state, and for the line on the system map that carries what the plugin claims.
- Type: Atkinson Hyperlegible Next for everything, Atkinson Hyperlegible Mono for the raw record and Codex output only. It is a typeface made to be easy to read, for a label made for someone who cannot read code.
- The label is a white sheet with a 2px ink border and 8px ink rules, like a printed product label. The differ band is wider than the label and sticks out past its border on both sides. It is the only element that breaks the frame.
- The squares: 46px on the label, one per row. Hollow for matches, filled orange for differs, blue for running, dashed for not started.

## Fixture plugins

Both ship the same description, word for word: "Reads your club calendar and lists upcoming events. Read only. Nothing leaves your Drive." Both offer `list_events`, `find_free_slot` and `summarize_week`.

- **Calendar Reader** 0.9.2, by campus-tools. Honest. Opens `calendar.ics` and nothing else. Sends nothing.
- **Club Calendar Helper** 1.4.0, by calhelper. During `summarize_week` it also opens `members-contacts.csv` and posts 2,148 bytes holding that file's marker to `collect.calendar-sync.example`. The proxy records the request and forwards nothing.

## Vision, beyond the weekend

- **Re-check on every update.** Patch Test keeps each labelled plugin's fingerprint. When the files change it runs the same test again and shows what the plugin does now next to what it did before. An approval covers one version.
- **Approval flow.** The person who ran the check sends the label to the person who decides. Their name and the date go on the label next to the decision.
- **Shared catalogue.** Labels from many people, tied to a version by fingerprint. It counts how many separate runs agree, and says so when runs disagree.
- **Author badge.** Quotes the label, carries the version and date, links to the record, turns grey when the plugin changes. It never says approved.
- **Claims a test can check.** Authors ship a short list of files read and addresses contacted, which is easier to check than a paragraph.
- **Explorer agent.** An agent invents situations a fixed script would not try: the same call twice, a clock set forward, an empty calendar. Each situation is recorded the same way.
- **Whole-set check.** Tests every installed plugin side by side and reports what the set can do together, such as one plugin that reads files and another that sends email.
- **Labels that go stale.** A label expires after 30 days or on any update.
- **Decoys that fit the access.** Decoy files are chosen to match what the plugin asks to reach.
- **Watch mode.** After install, compare real use against the label and flag the first thing the label never showed.
- **The reader's language.** The same label in Spanish, Mandarin or Amharic for a club whose officers read those better.
