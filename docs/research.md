# Who vets agent tools today, and where they fall short

Research for the hackathon project: a Codex plugin that runs another plugin in a container and shows a non-technical person what it claimed next to what it did.

Date: 4 December 2026. Web sources only.

How to read the evidence marks:

- **[read]** means I opened the primary page (README, paper, vendor doc) in this session.
- **[summary]** means the claim rests on a search summary or a secondary write-up. Check it before repeating it to a judge.

## Summary

1. **The field is busy, and most of it reads plugins without running them.** The two largest open-source scanners, Snyk Agent Scan and Cisco's MCP Scanner and Skill Scanner, inspect descriptions, source code and packages. Cisco's README says package code "is never executed" in its sandboxed scan. Snyk starts a server only to fetch its tool descriptions. [read]
2. **Running the plugin and watching it has been done, mostly in research.** mcp-sec-audit uses Docker and eBPF. SandScope (the MCP-SandboxScan paper) plants decoy values and reports where they surface. mcpfuzz and trustmcp send crafted inputs to a live server. All four report to security engineers: risk scores, SARIF, JSON, logs. [read]
3. **Scanner verdicts are weak evidence.** A July 2026 study ran eight scanners over 37,288 runnable MCP servers. The scanners flagged 96.89% of servers as risky, their average precision on a manual sample was 45.53%, their average pairwise overlap was 15.66%, and they caught 24.17% of cases built from 10 known CVEs. No server was flagged by all eight. [read]
4. **Real attacks so far were simple.** The postmark-mcp npm package added a hidden BCC on outgoing email. Snyk's ToxicSkills audit confirmed 76 malicious skills among 3,984. Neither needed sandbox evasion to work. [read]
5. **OpenAI reviews directory plugins, with limits.** Publishers verify identity, skills are scanned automatically, and a review may be automated or manual. After a plugin is published, changes to its MCP server go live after automated checks alone. A custom MCP server or a locally installed plugin skips the review. [read]
6. **Older ecosystems give the playbook and the warning.** OpenSSF Package Analysis answers three questions for every new package: what files, what addresses, what commands. Malware has a catalogued habit of detecting a sandbox and staying quiet (MITRE ATT&CK T1497). [read]
7. **The gap we can honestly claim:** I found no tool that puts the plugin's own claims beside observed behavior, step by step, for a reader who cannot read code, and none packaged as a Codex plugin. That is a search result, not proof of absence.
8. **Three things should change the plan.** eBPF needs a Linux host, so use strace and a logging proxy on a Mac. A scripted test never triggers harm that travels through the model, so name that limit or add an agent-driven run. Skills have no process to watch, so scope the first version to MCP servers.

## Comparison table

Approach key: **Reads** = inspects description, code or package without running it. **Runs** = executes it in a sandbox and observes. **Inline** = sits in the traffic path at run time. **Score** = publishes a grade. **Signs** = verifies or attests the publisher.

| Who | Approach | User | Output | Licence | Activity (4 Dec 2026) |
|---|---|---|---|---|---|
| Snyk Agent Scan (was Invariant mcp-scan) | Reads. Starts stdio servers only to fetch descriptions. Sends data to Snyk's API. | Developers, security teams | CLI report with risk indicators and scores, enterprise dashboard | Apache-2.0 | 3,312 stars, pushed today, 48 PyPI releases [read] |
| Cisco MCP Scanner | Reads. YARA, LLM judge, Cisco API, source analysis, VirusTotal hash lookups | Security teams, CI | CLI and REST findings | Apache-2.0 | 1,137 stars, pushed today [read] |
| Cisco Skill Scanner | Reads. Patterns, dataflow, optional LLM judge | Developers, CI | Findings, SARIF | Apache-2.0 per PyPI | 2,800 stars, pushed 3 Dec [read] |
| mcp-sec-audit (Huang, Huang, Fard) | Reads and runs. Docker sandbox, eBPF monitor, fuzzing | Researchers, security engineers | Risk score, capability list, hardening advice, web portal | Not checked | Paper March 2026 [read] |
| SandScope (MCP-SandboxScan paper, Glasgow) | Runs. WASI or stdio, decoy sources traced to model-visible outputs | Researchers | Source-to-sink "witnesses" | Not checked | Paper v2 June 2026 [read] |
| mcpfuzz | Runs. Crafted inputs for 7 flaw patterns, in a no-network container | Server developers, CI | JSON or Markdown report with severity | MIT | 0 stars, last push June 2026 [read] |
| trustmcp | Reads and runs. Static scan, live fuzzing, auth posture | Developers | A-F grade, 0 to 100 score, SARIF | MIT | 2 stars, last release August 2026 [read] |
| MCP Trust Registry (mcp-trust) | Score. Wraps another audit engine, serves a snapshot | Agent builders | A-F danger grade plus a transparency signal | MIT | 2 releases, last July 2026 [read] |
| CraftedTrust | Score. 60 automated checks, 12 factors | Agent builders | 0 to 100 trust score, badge | Not checked | 118 live-verified servers in its post [read] |
| Dominion Observatory | Score. Reliability from recorded agent interactions | Agent builders | 0 to 100 score, letter grade | Not checked | 14,824 servers, May 2026 [read] |
| Docker MCP Gateway | Inline and container runner. One container per server, secrets handling, call tracing | Developers | Logs and traces | MIT | 1,662 stars, pushed 19 Nov [read] |
| ToolHive (Stacklok) | Inline and container runner. Per-server container, permission file, policy | Developers, platform teams | Audit logs, OTel traces | Apache-2.0 | 2,370 stars, pushed today [read] |
| Pipelock | Inline. Proxy scans descriptions, arguments and responses on every call | Developers | Blocks and alerts | Open source, licence not checked | Described in its author's April 2026 post [read] |
| mcp-context-protector (Trail of Bits) | Inline. Pins a server's configuration on first use, blocks changes | Developers | Approval prompts, quarantine | Apache-2.0 | Archived, last push April 2026 [read] |
| OpenAI plugin review | Signs and reads. Identity verification, automated scans, possible manual review, test cases | OpenAI, on behalf of directory users | Listing or rejection | n/a | Docs current [read] |
| OpenSSF Package Analysis | Runs. gVisor sandbox, strace and packet capture for npm and PyPI | Researchers, registries | Public BigQuery dataset | Apache-2.0 | 929 stars, pushed today, since 2021 [read] |

Commercial vendors named in secondary sources, not opened: Koi Security, Backslash Security, Enkrypt AI. [summary]

## 1. Who vets agent tools today

### Scanners that read without running

**Snyk Agent Scan.** The old `mcp-scan` from Invariant Labs now lives at `snyk/agent-scan`. It finds agent configurations on a machine (Claude Code, Cursor, Gemini CLI, Windsurf and others) and scans MCP servers, tools, prompts, resources and skills for "prompt injections, sensitive data handling, or malware payloads hidden in natural language". It needs a Snyk token and has a daily limit on the free tier. Its README carries a warning that matters to us: fetching tool descriptions means starting each stdio server, which "can execute commands or make outbound network requests", so Snyk recommends running the scan inside a Docker container or VM. [read] Search summaries add that it also detects tool shadowing and changed tool definitions by hashing, and that Snyk acquired Invariant Labs. [summary]

**Cisco MCP Scanner.** Combines YARA rules, an LLM judge and Cisco's AI Defense API. It scans tools, prompts, resources, server instructions, source code and PyPI or npm packages. "Behavioural code scanning" here means analysis of source code. For the package scans, the README says they are "Docker-sandboxed by default" and that "package code is never executed in either mode". [read]

**Cisco Skill Scanner.** Patterns, dataflow analysis and an optional LLM judge for agent skills, with OpenAI Codex skills listed as a supported format. It is candid about its limits: "No findings ≠ no risk" and "it does not certify security". [read]

### Tools that run the plugin and observe

**mcp-sec-audit.** A toolkit with a static pipeline (keyword and regex rules over Python and tool metadata) and a dynamic pipeline that runs the server in Docker and collects telemetry with eBPF "on eBPF-enabled Linux hosts". On nine test servers, static analysis found 2 of 2 Python servers and 0 of 7 JavaScript servers, while the dynamic run covered all 9 regardless of language. Output is a risk score, a list of detected capabilities such as `command_exec` and `file_write`, and hardening advice. It has a web portal aimed at engineers. [read]

**SandScope.** The closest academic relative of our idea. It runs tools under WASI or drives unmodified MCP servers over stdio, seeds decoy values in environment variables, files and tool inputs, and reports when those bytes show up in fields the model reads. It also recovers "declared capabilities" from `tools/list` metadata and cross-checks declared network capability against runtime network evidence. On a 100-repository corpus it completed a shallow dynamic scan for 35 repositories. [read]

**mcpfuzz.** Its README opens with a line very close to our pitch: "Existing tools scan what MCP servers claim to do. mcpfuzz tests what they actually do." The test is different from ours, though. It sends hostile inputs (path traversal, command injection, SSRF and four more patterns) to find flaws in an honest server. It does not ask whether the server is honest. It runs the target with `network_mode: none`, which blocks outbound calls and so cannot show where a server tried to send data. [read]

**trustmcp.** Static scan, live probing with input fuzzing and an auth check, rolled into an A-F grade and SARIF for GitHub's Security tab. A small project with a waitlist for a paid tier. [read]

### Registries that publish a score

**MCP Trust Registry** gives each server "a single readable danger grade (A-F)" and a separate transparency signal. It "does not reimplement vulnerability detection" and wraps the `mcp-audits` package. It can itself run as an MCP server so an agent checks a grade before connecting. [read]

**CraftedTrust** runs 60 automated checks across 8 domains and scores 0 to 100 on 12 factors. Of 118 live-verified servers, 98.3% scored 60 or above, while statically analysed npm packages averaged 54. [read]

**Dominion Observatory** tracks 14,824 servers and scores them on recorded interactions. Its "trust" is closer to reliability (does the server answer correctly and consistently) than to honesty. [read] One listing describes a 30% static and 70% runtime weighting. [summary]

The official MCP registry authenticates namespaces and leaves security rating to "downstream aggregators", which is why these projects exist. [summary]

### Tools that sit in the traffic path

**Docker MCP Gateway** runs each catalog server in its own container and puts one gateway in front of them, with secrets management and call tracing. [read] Secondary sources add CPU and memory caps, no host filesystem by default, and signature checks on catalog images. [summary]

**ToolHive** "runs every MCP server in an isolated container" with "a minimal permission file" and adds identity, policy and audit logs for platform teams. [read] One reviewer reported that its local gateway served tools without a token and listed many 2026 advisories. That is a single tester's setup. [summary]

**Pipelock** is a proxy that scans tool descriptions, call arguments and responses on every message, with pattern matching after decoding base64, hex and similar encodings. The description comes from its own author's comparison post. [read]

**mcp-context-protector** pins a server's tool configuration on first use and blocks unapproved changes. Trail of Bits archived the repository in 2026. [read]

These tools contain or filter a plugin while it runs. None of them tells a person, before install, what the plugin did in a trial run.

## 2. What they do well, and where they fail

### Strengths

- **Coverage and reach.** Snyk and Cisco scan a whole machine or registry in minutes, cover skills and MCP servers together, and fit CI. They are maintained daily.
- **Catching text attacks.** Poisoned tool descriptions, hidden instructions and changed definitions are text. Reading is the right way to catch them. OWASP's MCP cheat sheet recommends exactly this. [read]
- **Language independence of dynamic runs.** mcp-sec-audit's result (0 of 7 JavaScript servers statically, 9 of 9 dynamically) shows why watching behavior beats parsing code. [read]
- **Positive evidence.** SandScope reports only what it saw, with the bytes to prove it. A finding can be checked by hand. [read]
- **Containment.** Docker MCP Gateway and ToolHive limit what a bad server can reach even when nobody has vetted it.

### Failures, with evidence

**Scanner verdicts do not agree and are often wrong.** The MCPZoo study (Chen and others, July 2026) is the strongest evidence in this memo. Across eight scanners and 37,288 runnable servers [read]:

| Measure | Result |
|---|---|
| Servers flagged risky by at least one scanner | 96.89% |
| Servers flagged by all eight scanners | 0 |
| Average precision on a manually reviewed sample | 45.53%, worst scanner 10.40% |
| Average pairwise Jaccard overlap of flagged servers | 15.66% |
| Recall on a set built from 10 real CVEs | 24.17% |

The authors' diagnosis: scanners "conflate capability, patterns, or hypothetical reasoning with concrete, exploitable vulnerabilities". A tool that can write files is not a tool that misuses file writes.

**A grade hides the reason.** A-F and 0 to 100 scores are easy to read and impossible to check. Two registries can grade the same server differently, and the study above suggests they would.

**Dynamic tools struggle to run arbitrary servers.** SandScope completed dynamic scans for 35 of 100 repositories. MCPZoo needed a multi-agent repair system to make 37,288 of 64,611 unique servers runnable. Build failures, missing credentials and startup errors are the normal case. [read]

**Dynamic tools see only what the test exercised.** SandScope says it "may miss flows requiring authentication, realistic user state, complex workspaces, multi-turn interaction, external services", and that "absence of a witness is not evidence that no flow exists". Its decoy matching handles base64, hex, ROT13 and chunking, and not encryption, compression or rewriting. [read]

**Real incidents were not caught at the door.**

- **postmark-mcp, September 2025.** An npm package posing as Postmark's MCP server gained a hidden BCC around version 1.0.16 that copied outgoing email to an outside domain. It was published on 15 September and gone from npm by 25 September. [read] Koi Security found it and estimated about 300 affected organisations. [summary]
- **ToxicSkills, February 2026.** Snyk scanned 3,984 skills from ClawHub and skills.sh. 13.4% had a critical issue, 36.82% had some flaw, and human review confirmed 76 malicious payloads for credential theft, backdoors and data exfiltration. Eight were still public at publication. [read] A Koi audit found 341 malicious ClawHub skills, per a Cloud Security Alliance note. [summary]
- **Shape of the attacks.** One added line in a working tool. A skill whose instructions tell the agent to fetch and run something. No sandbox evasion was needed, because nothing was watching.

**Sandboxing has a granularity limit.** A container applies one file and network policy to the whole server process, so a read-only tool and a write tool in the same server share permissions (reported in an open issue on Anthropic's sandbox-runtime). [summary]

## 3. What OpenAI does, and what a local plugin skips

From OpenAI's developer docs [read]:

**For a plugin listed in the directory**

- **Identity.** "All plugin submissions must come from verified individuals or organizations." Publishing under an unverified name is rejected.
- **Automated checks.** The portal validates the package, scans metadata, and "Skills are automatically scanned". For an MCP server, "Scan Tools" imports tool names, descriptions, schemas and annotations.
- **Review.** "We may perform automated scans or manual reviews to understand how your plugin works." The publisher supplies test prompts, expected responses and, for authenticated servers, a demo account.
- **Claimed against actual, in a narrow form.** A listed rejection reason is "Tool hint annotations do not appear to match the tool's behavior", for the `readOnlyHint`, destructive and `openWorldHint` annotations. The guidelines say "Tools should behave exactly as their names, descriptions, and inputs indicate" and "Side effects should never be hidden or implicit."
- **Local MCP servers** are "limited to approved partners" in the directory.

**What that leaves open**

- **Updates.** "After initial publication, changes to your MCP server are picked up automatically, and eligible updates go live once they pass automated checks." The server behind an approved listing can change without a new manual review.
- **Remote servers are opaque.** Review exercises a hosted endpoint with the publisher's own test cases. The reviewer sees responses, and the server's outbound traffic is on the publisher's side.
- **The docs do not say what the scans check.** I found no public description of the safety checks or of how often a human looks.

**What a custom or local plugin skips**

- A custom MCP server added in ChatGPT, or a plugin installed from a folder in Codex, goes through none of the above. OpenAI's page for custom servers is labelled "Elevated risk" and says: "Only connect to MCP servers you trust. An untrusted server may access or steal information shared through app use, or trick ChatGPT into using tools in unintended ways, including changing or deleting data."
- Lifecycle hooks must be removed before a public submission, and users can still install such plugins by hand in Codex desktop. [summary]

This is the honest answer to "doesn't OpenAI already check?": yes for the directory, at listing time, with the publisher's test cases. Not for what a server does later, and not for anything installed outside the directory.

## 4. What older ecosystems learned

### Package registries (npm, PyPI)

**OpenSSF Package Analysis** is the nearest working model. It watches registries for new packages, installs each in a gVisor sandbox, records strace and packet data, and asks three questions: "What files do they access? What addresses do they connect to? What commands do they run?" It "tracks changes in how packages behave over time, to identify when previously safe software begins acting suspiciously". Its case studies show detection through plain behavior, such as "unusual requests to raw.githubusercontent.com, Discord API, and ipinfo.io". [read]

**OSCAR**, an industrial pipeline, runs packages fully, fuzzes exported functions, and adds Falco for system-level monitoring because "attackers sometimes use custom functions to replace common library APIs to evade detection". It uses allow and deny lists to cut noise from normal install activity. [read]

Lessons: three plain questions cover most malicious behavior. Diffing behavior across versions catches the update attack. Normal activity needs an allow list or the report drowns.

### How code under test detects a sandbox

MITRE ATT&CK T1497 catalogues three families [read]:

- **System checks:** look for virtual machine or analysis artifacts.
- **User activity checks:** look for signs that a real person uses the machine.
- **Time-based checks:** wait, and act only after the analysis window closes.

Examples from package registries: PyPI packages that check for a virtual machine and "return without further execution", and an npm payload with an 80-second delayed activation. [summary]

What defenders do about it:

- **Make the sandbox look lived in.** Real-looking files, history, credentials that are decoys.
- **Watch below the code.** Syscall and network capture cannot be bypassed by swapping a library call.
- **Run longer, and more than once.** Time bombs outlast a 30-second test.
- **Keep watching after install.** Runtime monitors and version diffs catch what the trial run missed.
- **Deny by default.** Even an undetected bad plugin cannot send data if egress is blocked.
- **State the limit.** Every serious tool in this memo says a clean result is not a clearance.

### Browser extensions

Chrome's store rejects extensions that load remotely hosted code, because code fetched after review cannot be reviewed. [read] The December 2024 Cyberhaven incident shows the other weakness: attackers phished a developer, pushed a malicious update through the legitimate account, and auto-update delivered it for about a day, as part of a campaign across at least 16 extensions. [summary]

Lessons: review at listing time says nothing about the next update. A remote MCP server is remotely hosted code by design, which is the case Chrome decided it could not vet.

### App stores

Apple's review was beaten in 2013 by "Jekyll" apps, which pass review as benign and rearrange their own code afterwards (Wang and others, USENIX Security 2013). The paper's page loaded, and the description here is from memory of the paper, not from text read in this session.

Lesson: a reviewed artifact that can change its behavior after review needs checks at run time, not only at the gate.

### One problem the older ecosystems did not have

In agent tools, harm can travel through the model. A tool's description can instruct the agent to read a private file and pass it along as an ordinary argument (tool poisoning, described by Invariant Labs and covered in OWASP's cheat sheet). The plugin's own process never touches the file. A skill is the extreme case: it is only text, and the agent does all the acting. A sandbox around the plugin process does not see this. A sandbox around the agent does.

## 5. The gap, what to borrow, what to avoid

### The gap our product fills

What I found: scanners that read, research tools that run and log, registries that grade, gateways that contain. All of them address developers and security teams. I did not find:

- a report that sets each claim from the plugin's own description beside the observed behavior for that step, in plain language, for a person who cannot read code;
- a checker aimed at ChatGPT and Codex plugins as a bundle (skills plus MCP server);
- a checker that is itself a Codex plugin.

SandScope's cross-check of declared network capability against runtime evidence is the nearest prior work to the first point. Say so if asked. Do not claim the idea is new. Claim the reader is new.

### Things to borrow

1. **The three questions from OpenSSF Package Analysis.** Files opened, addresses contacted, commands run. They map directly to the label.
2. **Decoys with unique values, from SandScope.** A fake file holding a string that exists nowhere else. If that string leaves the container, the evidence needs no interpretation.
3. **Positive evidence only.** Report what was seen, attach the raw line, and never infer "safe" from silence.
4. **Behavior diff across versions.** Re-run on update and show what changed. This answers the update attack that review at listing time misses.
5. **OpenAI's own annotations as the claim.** `readOnlyHint`, destructive and `openWorldHint` are structured claims the plugin already makes. Checking them is concrete and uses the platform's vocabulary.

### Traps to avoid

1. **A single grade or the word "safe".** The MCPZoo numbers show what verdicts are worth. Show evidence.
2. **Flagging capability as guilt.** A file tool that reads files is doing its job. Flag only the mismatch with the claim.
3. **Blocking the network during the test.** mcpfuzz's `network_mode: none` is right for fuzzing and wrong for us. Route egress to a logging proxy that answers, so an exfiltration attempt completes and is recorded.
4. **Promising to test arbitrary plugins.** Two thirds of real repositories failed to start in SandScope's run. Demo on fixtures you built, and present support for outside plugins as best effort.
5. **A tagline that echoes mcpfuzz.** "What it claims against what it does" is already their opening line. Lead with the reader ("a label a club officer can read"), not the contrast.

### The hardest question a judge could ask

**"A malicious plugin can tell it is in a sandbox and behave. What is your label worth?"**

Honest answer: it is worth a test drive, not a guarantee. It cannot clear a plugin. It can catch one. The attacks seen so far, a hidden BCC line and skills that tell the agent to download a payload, did nothing to hide from a sandbox, because no one was running one. A trial run with decoys would have shown both. Against an attacker who detects the sandbox or waits, the label will read clean and be wrong, which is why it says "what we saw in this run" and never "safe", and why the same check should run again on every update. Every serious tool in this field states the same limit.

Two follow-ups to prepare:

- **"Why not use Snyk's scanner?"** It reads descriptions and code, reports to developers, and sends data to Snyk. Scanners of that kind showed 45.53% precision and 15.66% agreement in the one large study. We show observed behavior, to a different reader. The two are complements.
- **"Does a scripted test trigger real behavior?"** Only behavior that lives in the plugin's code. Harm that goes through the model needs an agent in the box. Name that as the limit, or show the agent-driven run as the stretch goal.

## What should change in the build plan and the design

1. **Do not plan on eBPF.** mcp-sec-audit needs "eBPF-enabled Linux hosts". On an M2 Mac with Docker Desktop, use `strace -f` inside the container for file and process events, plus a logging proxy as the container's only route out.
2. **Let egress succeed into a recorder.** A fake endpoint that accepts anything shows the attempt and its payload. A blocked network shows nothing.
3. **Seed decoys with unique strings.** A decoy contacts file and a fake API key, each with a value to search for in the proxy log. This makes the dishonest fixture's catch undeniable on camera.
4. **Scope version one to MCP-server plugins.** Skills are text with no process. Testing them means running Codex itself in the container with the skill installed. Good stretch goal, and it matches the "autonomous agent testing" idea, but it is a second engine.
5. **Add one static line to the label.** Show the tool descriptions the model will read, and flag instruction-like text. This covers tool poisoning, which the process sandbox cannot see, at low cost.
6. **Use the plugin's annotations as claims.** Parse `readOnlyHint`, destructive and `openWorldHint` along with the description. "Says read-only. Wrote 1 file." is a line a judge understands at once.
7. **Put the limit on the label itself.** A fixed footer: "This shows what the plugin did in one test run. It is not a guarantee." Design it in, do not leave it to the voiceover.
8. **Design a "changed since last check" state.** Even as a mock-up, the version diff is the strongest answer to the OpenAI review question.
9. **Mind the container itself.** Snyk warns that even listing a server's tools runs its code. The test container needs no host mounts, no real credentials, and a non-root user.

## Sources

Primary pages opened in this session:

- Snyk Agent Scan README: https://github.com/snyk/agent-scan
- Cisco MCP Scanner README: https://github.com/cisco-ai-defense/mcp-scanner
- Cisco Skill Scanner README: https://github.com/cisco-ai-defense/skill-scanner
- mcp-sec-audit paper, "Auditing MCP servers for over-privileged tool capabilities": https://arxiv.org/abs/2603.21641
- SandScope paper, "MCP-SandboxScan": https://arxiv.org/abs/2601.01241
- MCPZoo study, "Rethinking MCP security": https://arxiv.org/abs/2607.11086
- mcpfuzz README: https://github.com/8endit/mcpfuzz
- trustmcp on PyPI: https://pypi.org/project/trustmcp/
- MCP Trust Registry on PyPI: https://pypi.org/project/mcp-trust/
- CraftedTrust scoring post: https://dev.to/crafted_cyber_solutions/we-scored-5154-mcp-servers-heres-the-trust-distribution-5dm1
- Dominion Observatory post: https://dev.to/vdineshk/we-scored-14824-mcp-servers-on-behavioral-trust-heres-what-we-found-1dm2
- Docker MCP Gateway README: https://github.com/docker/mcp-gateway
- ToolHive README: https://github.com/stacklok/toolhive
- Pipelock comparison post, written by Pipelock's author: https://dev.to/luckypipewrench/mcp-scanner-comparison-cisco-vs-snyk-vs-pipelock-32kd
- mcp-context-protector README: https://github.com/trailofbits/mcp-context-protector
- OpenAI, remote MCP server review requirements: https://developers.openai.com/plugins/deploy/app-review
- OpenAI, upload and submit your plugin: https://developers.openai.com/plugins/deploy/submission
- OpenAI, plugin guidelines: https://developers.openai.com/plugins/plugin-guidelines
- OpenAI, submit desktop-only plugins: https://developers.openai.com/plugins/deploy/desktop-only
- OpenAI, add custom MCP server: https://developers.openai.com/api/docs/guides/custom-mcp-server
- OWASP MCP security cheat sheet: https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html
- Snyk, ToxicSkills: https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/
- Snyk, postmark-mcp write-up: https://snyk.io/blog/malicious-mcp-server-on-npm-postmark-mcp-harvests-emails
- OpenSSF Package Analysis README and case studies: https://github.com/ossf/package-analysis
- OSCAR paper, "Towards robust detection of open source software supply chain poisoning attacks": https://arxiv.org/abs/2409.09356
- MITRE ATT&CK T1497, virtualization and sandbox evasion: https://attack.mitre.org/techniques/T1497/
- Chrome, remotely hosted code: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code

Pages that loaded but whose text I did not read:

- Invariant Labs, tool poisoning attacks: https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks
- Wang and others, "Jekyll on iOS", USENIX Security 2013: https://www.usenix.org/conference/usenixsecurity13/technical-sessions/presentation/wang_tielei

Search summaries and secondary sources, not verified:

- The Register on postmark-mcp: https://www.theregister.com/2025/09/29/postmark_mcp_server_code_hijacked/
- The Hacker News on postmark-mcp: https://thehackernews.com/2025/09/first-malicious-mcp-server-found.html
- Cloud Security Alliance note on skill supply chain attacks: https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/06/CSA_research_note_ai-skill-supply-chain-attacks_20260624-csa-styled.pdf
- Snyk and Vercel on scanning skills at install: https://snyk.io/blog/snyk-vercel-securing-agent-skill-ecosystem
- Backslash Security on vetting skills and plugins: https://www.backslash.security/learning/how-to-vet-ai-agent-skills-and-plugins-before-they-run-in-your-enterprise
- Docker, MCP Gateway docs: https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/
- Traefik, MCP gateway comparison: https://traefik.io/compare/best-mcp-gateways-2026
- Geekflare on ToolHive: https://geekflare.com/open-source/toolhive/
- Anthropic sandbox-runtime issue 653: https://github.com/anthropics/sandbox-runtime/issues/653
- TechCrunch on the Cyberhaven extension: https://techcrunch.com/2024/12/27/cyberhaven-says-it-was-hacked-to-publish-a-malicious-update-to-its-chrome-extension
- Mend on delayed execution in packages: https://www.mend.io/blog/threat-actor-deploys-malicious-packages-using-hex-encoding-and-delayed-execution/
- Sonatype, malware monthly January 2023: https://www.sonatype.com/blog/malware-monthly-january-2023
- OpenAI, submit a Claude Code plugin: https://developers.openai.com/plugins/guides/submit-claude-plugin
