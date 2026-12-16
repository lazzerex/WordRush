# Security Policy

## Supported Versions

Security fixes are applied to the `main` branch and deployed to the live site.

| Version / Branch | Supported |
|------------------|-----------|
| `main`           | Yes       |
| Older branches   | No        |

## Reporting a Vulnerability

Do not open a public GitHub issue for security vulnerabilities.

Report issues privately through GitHub Security Advisories:

- [Report a vulnerability](https://github.com/lazzerex/WordRush/security/advisories/new)

Include as much of the following as possible:

- Affected route, component, or database policy/RPC
- Step-by-step reproduction instructions or proof of concept
- Potential impact (such as PII exposure, privilege escalation, auth bypass, or score tampering)
- Suggested remediation, if you have one

## Response Process

- Reports are acknowledged within 7 days.
- Confirmed issues are patched on a private branch or fix PR before public disclosure.
- Please allow reasonable time to deploy a fix and apply any required database migrations before publishing details.

## Testing Guidelines

- Test against a local or self-hosted instance whenever possible.
- Do not run automated vulnerability scanners, denial-of-service traffic, or destructive requests against the hosted demo (`wordrush-io.vercel.app`) or third-party infrastructure.
