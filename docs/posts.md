# Social posts for him to paste (before submissions close)

## X
A crew of Omega agents that works a SonarQube project overnight.

It reads the issues, hands each one to Tirion, and opens a pull request only when the quality gate passes. Kill it mid-fix and it resumes without repeating the step.

Built for the Night Shift hackathon by @WeMakeDevs with @SonarSource and @FutureAGI_.

Repo: github.com/s0mth1n/night-crew

## LinkedIn
I built a night crew for SonarQube for the Night Shift hackathon by WeMakeDevs, with Sonar and Future AGI.

The idea is simple: the boring part of a codebase is not writing code, it is the queue of issues nobody gets to. So the crew reads the open issues each night, picks the ones that are safe to fix without a person, hands each one to Tirion (Sonar's coding agent) in its own git worktree, runs the checks, and opens a pull request only when the SonarQube quality gate on that pull request passes. Anything that fails the gate is closed with the reason.

The part I care most about is what it does when something goes wrong. Kill the process in the middle of a fix and start it again: it resumes from its last saved step, resets the half-written worktree, and finishes the job once. Steps that cannot be repeated, like pushing or opening a pull request, are refused rather than replayed. In the morning you get a report that leads with what it refused to touch and why.

Agents run on Omega from Future AGI, every code change goes through Tirion, and the whole thing ran unattended overnight in GitHub Actions with a timestamped log in the repository.

Repo: github.com/s0mth1n/night-crew
