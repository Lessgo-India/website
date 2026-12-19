export function selectBugHouseReloadTarget(
  filter,
  page,
  pageBecameEmpty = false,
) {
  return {
    filter,
    page: pageBecameEmpty && page > 1 ? page - 1 : page,
  };
}

export function formatBugDetailsForClipboard(bug, filedAt) {
  const isFeedback = bug.kind === "feedback";
  const label = isFeedback ? "Feedback" : "Bug";
  return [
    `${label} details`,
    `Title: ${bug.title || "Untitled report"}`,
    `Status: ${bug.done ? "Resolved" : "Open"}`,
    `Filed: ${filedAt}`,
    ...(isFeedback ? [] : [`Screen: ${bug.screen || "Not provided"}`]),
    `Reporter: ${bug.userName || "Unknown"}`,
    `User ID: ${bug.userId || "Unavailable"}`,
    `${label} ID: ${bug.id}`,
    "",
    "Description:",
    bug.description || "No description provided.",
  ].join("\n");
}

export function createLatestRequestGate() {
  let sequence = 0;
  return {
    begin() {
      sequence += 1;
      return sequence;
    },
    invalidate() {
      sequence += 1;
    },
    isCurrent(requestId) {
      return requestId === sequence;
    },
  };
}
