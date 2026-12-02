# Agent Instructions

## Commit Message Guidelines

Commit messages must follow the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) specification.
**Always write the entire commit message (subject, body, and footers) in English**, even when the conversation or the issue is in Japanese.

### Format

```text
<type>(<scope>): <description>

<body>

<footer>
```

- `type`: one of `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- `scope` (optional): the affected module or area, e.g. `auth-provider`, `http-client`, `package`
- `description`: imperative mood, starting with a lowercase letter, no trailing period
- `body` and `footer` are optional. For breaking changes, add `!` after the type/scope (e.g. `feat(api)!: ...`) and explain the change in a `BREAKING CHANGE:` footer

### Examples

```text
feat: add FetchClient class to replace axios
fix(auth-provider): prevent timer leak in fetchToken()
chore(package): bump engines.node to >=18.18.0
```

## Pull Request Guidelines

When creating a pull request, please include **only the Overview section** in the PR description.
**Please write the PR title and description in English.**

### Overview Structure

The Overview should contain:

- A brief summary of what changes were made
- The purpose or reason for the changes
- Any important context reviewers should know

**Note:** Do not include detailed implementation details, file-by-file breakdowns, or other verbose sections. Keep the PR description concise and focused on the overview.

### Merging and Releases

Releases are automated with [release-please](https://github.com/googleapis/release-please).

- Pull requests are merged with **Squash merge**. The PR title becomes the commit message on `main`, so write it as a Conventional Commit (see above).
- release-please builds the next version and `CHANGELOG.md` from those titles: `fix` bumps the patch version, `feat` the minor version, and `!` or `BREAKING CHANGE` the major version. A title that is not a Conventional Commit is not listed in the release notes and does not trigger a bump.
- Do not edit the `version` in `package.json` or `CHANGELOG.md` by hand, and do not run `npm version`. The release PR does it.
- To release, review and merge the release PR that release-please opens. Merging it creates the `vX.Y.Z` tag and GitHub Release and publishes to npm.
- This repository and `CHANGELOG.md` are public. Keep internal details, ticket numbers, and customer names out of branch names, PR titles, and PR descriptions.
