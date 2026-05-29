# openclaw-xhigh-guard

Idempotent local guard for an OpenClaw/pi-ai compatibility edge case: custom OpenAI-compatible Responses models can declare `compat.supportedReasoningEfforts` including `xhigh`, while the lower-level pi-ai clamp path may only check `model.thinkingLevelMap.xhigh` and downgrade `xhigh` to `high`.

This guard patches `@earendil-works/pi-ai/dist/models.js` so `xhigh` remains available when the model explicitly declares it in `compat.supportedReasoningEfforts`.

It is intentionally conservative:

- Models that declare `xhigh` keep `xhigh`.
- Models that do not declare `xhigh` still clamp to `high`.
- Existing `thinkingLevelMap.xhigh = null` style explicit disable remains respected by the surrounding pi-ai logic.
- The script backs up the target before changing it.
- The script is safe to run repeatedly.

## Why

Without the patch, this model config can show `Think: xhigh` in OpenClaw while the outbound request seen by an upstream OpenAI-compatible proxy is actually `high`:

```json
{
  "reasoning": true,
  "compat": {
    "supportedReasoningEfforts": ["low", "medium", "high", "xhigh"]
  }
}
```

The patch target is the pi-ai helper that computes supported thinking levels.

## Usage

Default target:

```text
/root/.openclaw/workspace/.npm-global/lib/node_modules/openclaw/node_modules/@earendil-works/pi-ai/dist/models.js
```

Run:

```bash
node openclaw-xhigh-guard.mjs
```

Override target if your OpenClaw install lives elsewhere:

```bash
OPENCLAW_XHIGH_GUARD_TARGET=/path/to/openclaw/node_modules/@earendil-works/pi-ai/dist/models.js \
  node openclaw-xhigh-guard.mjs
```

Expected validation output:

```json
{"compatClamp":"xhigh","plainClamp":"high"}
```

## systemd integration

Example user-service drop-in for OpenClaw Gateway:

```ini
# ~/.config/systemd/user/openclaw-gateway.service.d/10-xhigh-guard.conf
[Service]
ExecStartPre=/usr/bin/node /path/to/openclaw-xhigh-guard.mjs
```

Optional path watcher to re-run after OpenClaw/pi-ai updates overwrite the target:

```ini
# ~/.config/systemd/user/openclaw-xhigh-guard.service
[Unit]
Description=OpenClaw xhigh guard for pi-ai models.js

[Service]
Type=oneshot
ExecStart=/usr/bin/node /path/to/openclaw-xhigh-guard.mjs
```

```ini
# ~/.config/systemd/user/openclaw-xhigh-guard.path
[Unit]
Description=Run OpenClaw xhigh guard when pi-ai models.js changes

[Path]
PathChanged=/root/.openclaw/workspace/.npm-global/lib/node_modules/openclaw/node_modules/@earendil-works/pi-ai/dist/models.js
Unit=openclaw-xhigh-guard.service

[Install]
WantedBy=default.target
```

Enable:

```bash
systemctl --user daemon-reload
systemctl --user enable --now openclaw-xhigh-guard.path
systemctl --user restart openclaw-gateway.service
```

## Notes

This is a local guard, not an official OpenClaw or pi-ai fix. A better upstream fix would bridge OpenClaw model `compat.supportedReasoningEfforts` into the lower-level pi-ai thinking-level support check.
