const ui = require("@opencode/ui")
const { commandArgs, running, stages, summary } = require("./data")

/** @type {UiBoxProps} */
const row = { w: "full", align: "center", gap: 8 }
/** @type {UiTextProps} */
const small = { size: 12, lineHeight: 17, color: "text-weak" }
/** @type {UiTextProps} */
const code = { ...small, mono: true, selectable: true }
/** @type {UiTextProps} */
const body = { size: 13, lineHeight: 19, color: "text-base", wrap: true }
/** @type {UiTextProps} */
const title = { ...body, color: "text-strong", weight: "semibold" }
/** @param {"danger" | "success" | "warning" | "info"} kind */
const pill = (text, kind) => ui.row({
  gap: 4, radius: 6, px: 7, py: 3, align: "center", fill: `status-${kind}-bg`,
}, [ui.text(text, { size: 11, weight: "medium", color: `status-${kind}` })])

function action(key, icon, text, onPress) {
  return ui.iconButton({ key, icon, label: text, help: text, onPress, size: "small" })
}

function phase(run) {
  if (run.round < run.latestRound) return pill("Read-only", "info")
  if (run.aborted) return pill("Aborted", "danger")
  if (run.landed) return pill("Landed", "success")
  const flow = run.flow
  if (flow && (running(run) || flow.error)) {
    const name = flow.phase[0].toUpperCase() + flow.phase.slice(1)
    return flow.error ? pill(name + " failed", "danger") : pill(name + " · R" + flow.round, "info")
  }
  if (run.warning) return pill("Incomplete", "warning")
  if (run.request) return pill("Changes requested", "warning")
  if (run.reviewed) return pill("Human review", "info")
  return pill(run.round ? "Awaiting reviews" : "Started", "info")
}

const stageText = {
  planning: ["Plan", "Map the task to the owner’s acceptance checks."],
  building: ["Build", "Two builders work independently from the same commit."],
  repairing: ["Repair", "Return feedback to the original builder and prepare the final round."],
  checking: ["Check", "Freeze both candidates and run the checks in clean copies."],
  reviewing: ["Blind review", "Two reviewers inspect both changes for reproducible bugs."],
  proposing: ["Proposal", "Summarize the files, risks and findings for each candidate."],
  gate: ["Human decision", "Stop for the owner to review the exact commits."],
}

function progress(run) {
  const steps = stages(run)
  if (!steps.length) return null
  const current = steps.indexOf(run.flow?.phase)
  return ui.col({ w: "full", gap: 14 }, [
    ui.text("Run progress", title),
    ui.col({ w: "full", radius: 10, border: "border-base", borderWidth: 1, clip: true }, steps.map((step, index) => {
      const [name, detail] = stageText[step]
      const active = current === index
      const failed = active && run.flow.error
      const done = index < current
      return ui.row({ ...row, px: 12, py: 9, gap: 12, fill: active ? "surface-1" : "bg-base" }, [
        done ? ui.icon("circle-check", { size: 16, color: "status-success" })
          : ui.text(String(index + 1).padStart(2, "0"), { ...small, mono: true, color: active ? "text-strong" : "text-weak" }),
        ui.col({ w: 0, grow: 1, gap: 2 }, [
          ui.text(name, active ? title : body),
          ui.text(detail, { ...small, wrap: true }),
        ]),
        failed ? pill("Failed", "danger") : active ? pill("In progress", "info") : null,
      ])
    })),
    run.plan && ui.col({ w: "full", gap: 6 }, [
      ui.text("Plan preview", title),
      ui.text(run.plan, { ...body, selectable: true, maxLines: 7 }),
    ]),
  ])
}

function rounds(state, actions, compact) {
  const { run, latest } = state
  const options = [latest.previous, latest].map(item => {
    const selected = item.round === run.round
    const historical = item.round !== latest.round
    return ui.col({
      key: "round-" + item.round, role: "button", label: "Round " + item.round,
      onPress: () => actions.round(item.round), focusable: true, selected,
      grow: 1, w: 0, pad: compact ? 8 : 11, gap: 5, radius: 9,
      borderWidth: 1, border: selected ? "accent" : "border-base",
      fill: selected ? "surface-1" : "bg-base", hover: "surface-hover",
    }, [
      ui.row({ ...row, gap: 4 }, [
        ui.text("Round " + item.round, title), ui.spacer(),
        !compact && ui.text(historical ? "History" : "Current", small),
      ]),
      ui.text(summary(item), { ...small, wrap: true }),
    ])
  })
  return ui.col({ w: "full", gap: 6 }, [
    ui.row({ w: "full", gap: 10 }, options),
    ui.text("A and B are assigned at random in each round.", { ...small, wrap: true }),
  ])
}

function candidate(side, run, selected, actions, compact) {
  const item = run.sides[side]
  const onPress = () => actions.change({ side })
  const status = item.passed === true ? pill("Passed", "success")
    : item.passed === false ? pill("Failed", "danger") : pill("Pending", "warning")
  const lines = item.proposal ? [] : item.patch.split("\n")
  const additions = item.proposal?.additions ?? lines.filter(line => line.startsWith("+") && !line.startsWith("+++ ")).length
  const deletions = item.proposal?.deletions ?? lines.filter(line => line.startsWith("-") && !line.startsWith("--- ")).length
  return ui.col({
    key: "candidate-" + side, role: "button", label: "Candidate " + side,
    focusable: true, onPress, selected, grow: 1, w: 0, gap: 10, pad: compact ? 9 : 13,
    radius: 10, fill: selected ? "surface-1" : "bg-base", hover: "surface-hover",
    border: selected ? "accent" : "border-base", borderWidth: selected ? 1.5 : 1,
  }, [
    ui.row({ ...row, gap: 4 }, [
      ui.text(compact ? side : "Candidate " + side, title),
      ui.spacer(), status,
    ]),
    ui.row({ ...row, gap: compact ? 3 : 6 }, [
      ui.text(item.sha.slice(0, compact ? 8 : 12) || "—", { ...code, selectable: false, size: 11, truncate: true, shrink: true }),
      ui.spacer(),
      ui.text("+" + additions, { size: 12, mono: true, color: "status-success" }),
      ui.text("−" + deletions, { size: 12, mono: true, color: "status-danger" }),
    ]),
  ])
}

function riskSummary(side, proposal) {
  const { files, findings, risks } = proposal
  const counts = files + (files === 1 ? " file" : " files") + " · " +
    findings + (findings === 1 ? " finding" : " findings")
  const details = risks.length ? risks.slice(0, 6).join(" · ").slice(0, 300) : "No risk flags"
  return ui.row({ ...row, align: "start" }, [
    ui.icon(risks.length || findings ? "circle-exclamation" : "circle-check", {
      color: risks.length || findings ? "status-warning" : "status-success", size: 15, mt: 1,
    }),
    ui.text(side + " · " + counts + " · " + details, { ...small, wrap: true, minW: 0, grow: 1 }),
  ])
}

function patchRows(patch) {
  const lines = patch.trimEnd().split("\n")
  const rows = []
  for (const line of lines.slice(0, 100)) {
    if (/^(index |--- |\+\+\+ )/.test(line)) continue
    const file = line.startsWith("diff --git ")
    const hunk = line.startsWith("@@")
    const tone = line.startsWith("+") ? "success" : line.startsWith("-") ? "danger" : ""
    rows.push(ui.row({
      w: "full", px: 10, py: file ? 8 : 2, gap: 6, align: "center",
      fill: file || hunk ? "bg-weak" : tone ? `status-${tone}-bg` : "bg-base",
    }, [
      file && ui.icon("file-document", { size: 15, color: "icon-weak" }),
      ui.text((file ? line.replace(/^diff --git .* b\//, "") : line).slice(0, 480) + (line.length > 480 ? "…" : ""),
        { ...code, size: 12, lineHeight: 18, wrap: true, grow: 1, minW: 0,
          weight: file ? "semibold" : "regular", color: hunk ? "text-weak" : "text-strong" }),
    ]))
  }
  if (lines.length > 100) rows.push(ui.text("Preview limited to 100 lines. Open the full patch above.", body))
  return ui.col({ w: "full", radius: 9, clip: true, border: "border-base", borderWidth: 1, pb: 6 }, rows)
}

function opinions(item) {
  if (!item.reviews.length) return ui.text("Waiting for two reviews of this round.", body)
  return ui.col({ w: "full", gap: 10 }, item.reviews.map((review, i) =>
    ui.col({ w: "full", gap: 8, pad: 12, border: "border-base", borderWidth: 1, radius: 9 }, [
      ui.row(row, [
        ui.text("Reviewer " + (i + 1), title), ui.spacer(),
        review.bugs.length ? pill("Verify findings", "warning") : pill("No findings", "success"),
      ]),
      ui.text(review.model, { ...code, truncate: true }),
      ui.text(review.summary.slice(0, 3000), body),
      ...review.bugs.slice(0, 8).map(bug => ui.col({
        w: "full", gap: 4, pad: 10, radius: 6, fill: "status-warning-bg",
      }, [
        ui.text("Reproduce", title), ui.text(bug.steps.slice(0, 1000), body),
        ui.text("Expected  " + bug.expected.slice(0, 1000), body),
        ui.text("Actual  " + bug.actual.slice(0, 1000), body),
      ])),
      review.bugs.length > 8 && ui.text("Open the review file to see all findings.", small),
    ])))
}

function evidence(state, actions) {
  const item = state.run.sides[state.side]
  const ext = state.tab === "Changes" ? "patch" : state.tab === "Checks" ? "log" : "reviews"
  const available = ext === "reviews" ? state.run.reviewed : !!item[ext]
  return ui.col({ w: "full", gap: 10 }, [
    ui.row({ ...row, gap: 2 }, [
      ...["Changes", "Checks", "Reviews"].map(tab =>
        ui.button({ key: "show-" + tab, text: tab, size: "small",
          variant: state.tab === tab ? "neutral" : "ghost",
          onPress: () => actions.change({ tab }) })),
      ui.spacer(),
      available && action("full", "open-file", "Open full file", () => actions.open(ext)),
    ]),
    ext === "reviews" ? opinions(item)
      : !available ? ui.text("No evidence available.", body)
      : ext === "patch" ? patchRows(item.patch)
      : ui.text((item.log.length > 6000 ? "…\n" : "") + item.log.slice(-6000), { ...code, wrap: true }),
  ])
}

function footer(state, actions, compact) {
  const { run, side } = state
  if (run.round < run.latestRound) {
    return ui.col({ w: "full", gap: 8 }, [
      ui.text(run.warning || "Round 1 is read-only. Review the latest round before landing.",
        { ...body, color: run.warning ? "status-warning" : "text-weak" }),
      ui.button({ key: "back-to-latest", text: "Return to round 2", variant: "neutral",
        w: "full", disabled: state.busy, onPress: () => actions.round(2) }),
    ])
  }
  if (run.aborted) return ui.text("Run closed. Evidence is available for review.", body)
  if (run.landed) return ui.text("Landed " + run.landed + " on " + run.branch, title)
  if (running(run)) return ui.text("Run in progress. Refresh to check the latest phase.", body)
  if (run.warning) return ui.text(run.warning, { ...body, color: "status-warning" })
  const available = key => !!commandArgs(key, run, side)
  const advance = available("advance")
  const decision = !advance && run.round > 0
  const item = run.sides[side]
  const hint = advance ? "Advancing runs models and generated code. Charges may apply."
    : !item.passed ? "Checks failed. Inspect the log before deciding."
    : item.reviews.some(review => review.bugs.length) ? "Verify findings before approving in Terminal."
    : "Confirm the exact commit in Terminal to land locally."
  /** @param {ButtonVariant} variant */
  const button = (key, text, variant) => ui.button({
    key, text, variant, grow: 1, disabled: state.busy || state.launching || state.needsRefresh || !available(key),
    onPress: () => actions.decide(key),
  })
  const primary = decision ? button("land", "Approve " + side, "primary")
    : button("advance", run.flow?.error ? "Resume run" : "Advance run", "primary")
  const changes = available("changes") && button("changes", "Request changes", "neutral")
  return ui.col({ w: "full", gap: 8 }, [
    compact && changes && ui.row(row, [primary]),
    ui.row(row, [
      (!compact || !changes) && primary,
      changes,
      button("abort", "Abort", "outline"),
    ]),
    ui.text(state.notice || (state.copied ? "Command copied" : hint), { ...small, wrap: true }),
  ])
}

function runLabel(name, limit) {
  if (name.length <= limit) return name
  return name.slice(0, limit - 6) + "…" + name.slice(-5)
}

function panel(state, width, actions) {
  const { run, latest, paths } = state
  const compact = width < 410
  const pad = compact ? 12 : 18
  const name = run?.path.split("/")[1] || ""
  const sameCommit = run?.sides.A.sha && run.sides.A.sha === run.sides.B.sha
  return ui.col({ w: "full", h: "full", fill: "bg-base" }, [
    ui.row({ ...row, px: pad, py: 12 }, [
      ui.icon("factory", { size: 18, color: "icon-strong" }),
      ui.text("Local runs", title), ui.spacer(),
      width < 490 ? action("workbench", "arrow-up-right", "Open workbench · npm run dev", actions.workbench)
        : ui.button({ key: "workbench", text: "Workbench", size: "small", icon: "arrow-up-right",
          variant: "ghost", help: "Start npm run dev first", onPress: actions.workbench }),
      run && ui.button({ key: "runs", text: runLabel(name, compact ? 9 : 16), help: name, size: "small",
        variant: "ghost", icon: "chevron-down", maxW: 174,
        onPress: () => actions.change({ picking: !state.picking }) }),
      action("refresh", "refresh", "Refresh runs", () => actions.refresh()),
    ]),
    ui.divider(),
    ui.col({ key: "factory-content", w: "full", grow: 1, minH: 0, scrollY: true, gap: 18, pad }, [
      state.picking && ui.col({ w: "full", gap: 4 }, paths.map(path =>
        ui.button({ key: path, text: runLabel(path.split("/")[1], compact ? 24 : 40), help: path, variant: path === run.path ? "neutral" : "ghost",
          onPress: () => actions.refresh(path) }))),
      state.error && ui.text(state.error, body),
      !run && (state.busy ? ui.text("Reading local runs…", body) : ui.col({ w: "full", gap: 14 }, [
        ui.text("Compare your first build", { ...title, size: 19, lineHeight: 25 }),
        ui.text("Start a demo from the hunmar-stack terminal. Two simulated builders will try to fix the same queue bug.", body),
        ui.text("python -m factory demo .runs/queue-demo", { ...code, wrap: true }),
        ui.button({ key: "demo", text: state.copied ? "Copied" : "Copy demo command",
          icon: "copy", variant: "primary", onPress: actions.demo }),
        ui.text("Refresh this panel when the command finishes.", body),
      ])),
      run && ui.col({ w: "full", gap: 8 }, [
        ui.text(latest.title || "Untitled task", { ...title, size: 19, lineHeight: 25, tracking: -0.3 }),
        ui.row(row, [
          ui.icon("branch", { size: 14, color: "icon-weak" }),
          ui.text(latest.branch, { ...small, truncate: true, shrink: true }),
          ui.text(latest.base.slice(0, 8), code), ui.spacer(),
          phase(run),
        ]),
        ui.text([
          "Round " + (run.round || 1) + " of 2",
          sameCommit && "Same commit",
          run.round > 0 && !latest.previous && summary(run),
        ].filter(Boolean).join(" · "), { ...small, wrap: true }),
        run.flow?.error && ui.text(run.flow.error.slice(0, 500), { ...body, color: "status-danger" }),
        run.request && ui.text("Requested for " + run.request.side + " · " + run.request.reason.slice(0, 500), body),
      ]),
      run && progress(run),
      latest?.previous && rounds(state, actions, compact),
      run && run.round > 0 && ui.row({ w: "full", gap: 10 }, ["A", "B"].map(side =>
        candidate(side, run, state.side === side, actions, compact))),
      run?.sides[state.side].proposal && riskSummary(state.side, run.sides[state.side].proposal),
      run && run.round > 0 && evidence(state, actions),
      run && run.reviewed && state.tab === "Changes" && ui.col({ w: "full", gap: 8 }, [
        ui.text("Review notes", title),
        ...run.sides[state.side].reviews.map((review, i) => ui.row({
          ...row, align: "start", gap: 9,
        }, [
          ui.icon(review.bugs.length ? "circle-exclamation" : "circle-check", {
            color: review.bugs.length ? "status-warning" : "status-success", size: 15, mt: 2,
          }),
          ui.text("Reviewer " + (i + 1), { ...small, mono: true }),
          ui.text(review.summary.slice(0, 300), { ...body, grow: 1, minW: 0, maxLines: 2 }),
          review.bugs.length > 0 && ui.text(String(review.bugs.length) + " to verify", small),
        ])),
      ]),
    ].filter(Boolean)),
    run && ui.divider(),
    run && ui.col({ w: "full", px: pad, py: 14 }, [footer(state, actions, compact)]),
  ])
}

module.exports = { panel }
