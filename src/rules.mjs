// The crew does not judge issues on vibes. It touches a named set of rules and
// refuses everything else by name, which is what makes an empty night possible.
export const ALLOWED = new Map([
  ["javascript:S1128", "remove an unused import"],
  ["javascript:S1481", "remove an unused local variable"],
  ["javascript:S1854", "remove a useless assignment"],
  ["javascript:S3626", "remove a redundant jump"],
  ["javascript:S4036", "run a command with a PATH of fixed, unwriteable directories"],
  ["javascript:S6582", "use optional chaining instead of a chain of checks"],
  ["githubactions:S6505", "stop lifecycle scripts running during install"],
  ["githubactions:S6506", "require https on a download"],
  ["githubactions:S8233", "move write permissions from the workflow to the job"],
  ["githubactions:S8543", "pin dependency versions"],
  ["githubactions:S8482", "verify a downloaded artifact before running it"],
]);

export const allowed = (rule) => ALLOWED.has(rule);
export const reason = (rule) => `rule ${rule} is not on the crew's allowlist`;
