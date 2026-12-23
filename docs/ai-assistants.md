# AI assistants (MCP)

Den Duty is an [MCP](https://modelcontextprotocol.io) server, so an AI assistant can use it for you:

- "What's left for Ava today?"
- "Approve everything that's waiting, and give Ben a high five on the dishes."
- "Add milk and eggs to the grocery list."
- "Remind me to book the dentist every 6 months, starting March 3."
- "Start a 2-day time-out from Roblox for Ben, and let him buy it back at 10 points an hour."

The server lives at `https://YOUR-SERVER/api/v1/mcp` and uses the same home API tokens as the [API](../README.md#api).
Every tool is an `/api/v1` endpoint run with your token, so it does exactly what the app does, and anything it changes
is credited to the token by name in the points history.

## 1. Make a token

**Settings → Home Assistant, automations and the API → New token.** Give it a name the family will recognize in the
history (say "Assistant"), and pick:

- **Read** if the assistant should only look (chores, points, the calendar…). It only gets the tools that look.
- **Control** if it may also change things (approve chores, give points, add to lists…).

## 2. Connect your assistant

The server answers plain HTTP POSTs with JSON (MCP's "Streamable HTTP" transport, without a server stream), and needs
the token as an `Authorization: Bearer dnk_…` header. Use a client that can send that header.

**Claude Code**

```bash
claude mcp add --transport http den-duty https://YOUR-SERVER/api/v1/mcp \
  --header "Authorization: Bearer dnk_YOUR_TOKEN"
```

**Claude Desktop and other clients that take a command** (through the `mcp-remote` bridge, which needs Node.js):

```json
{
  "mcpServers": {
    "den-duty": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://YOUR-SERVER/api/v1/mcp", "--header", "Authorization:${DEN_DUTY_AUTH}"],
      "env": { "DEN_DUTY_AUTH": "Bearer dnk_YOUR_TOKEN" }
    }
  }
}
```

Treat a control token like a house key: anyone with it can approve chores and move points. Delete it in Settings when
you stop using it.

## What it can do

✎ marks the tools that change things (control tokens only).

| Area | Tools |
| --- | --- |
| Home | `get_me`, `get_home` |
| Kids | `list_kids` |
| Chores | `list_chores`, ✎ `create_chore`, ✎ `update_chore`, ✎ `retire_chore`, `list_chore_days`, `list_routines`, `list_review_queue`, ✎ `approve_chores`, ✎ `mark_chore_done`, ✎ `approve_chore`, ✎ `send_chore_back`, ✎ `undo_chore` |
| Points | `get_points_history`, ✎ `give_points`, `list_goals`, ✎ `add_goal`, ✎ `redeem_goal` |
| Shop | `list_shop_rewards`, ✎ `add_shop_reward`, ✎ `update_shop_reward`, ✎ `remove_shop_reward`, ✎ `buy_reward_for_kid`, `list_shop_orders`, ✎ `hand_over_order`, ✎ `refund_order` |
| Family goals | `list_family_goals`, ✎ `add_family_goal`, ✎ `update_family_goal`, ✎ `celebrate_family_goal`, ✎ `remove_family_goal` |
| Allowance | `get_allowance`, ✎ `set_weekly_allowance`, ✎ `turn_points_into_money`, ✎ `add_money`, ✎ `take_money_out`, ✎ `move_money` |
| Time-outs | `list_timeouts`, ✎ `start_timeout`, ✎ `change_timeout`, ✎ `approve_time_buyback`, ✎ `deny_time_buyback` |
| Reminders | `list_reminders`, ✎ `add_reminder`, ✎ `update_reminder`, ✎ `complete_reminder`, ✎ `reopen_reminder`, ✎ `delete_reminder` |
| Lists | `list_lists`, ✎ `add_list_item`, ✎ `update_list_item`, ✎ `remove_list_item`, ✎ `clear_done_items` |
| Calendar | `list_calendar_events`, ✎ `add_calendar_event`, ✎ `update_calendar_event`, ✎ `delete_calendar_event` |
| Parent Duty | `list_parent_duty`, `list_parent_duty_history`, ✎ `add_parent_duty`, ✎ `update_parent_duty`, ✎ `close_parent_duty`, ✎ `reopen_parent_duty` |
| Practice | `list_practices` |
| Stats | `get_weekly_archive` |
| Events | `list_events` |

Each tool's inputs are typed (whole numbers, dates as `YYYY-MM-DD`, money in cents, fixed choices such as the jars),
and the `/api-docs` page on your server describes every one. Tools that delete or take something back are marked as
destructive, so assistants that ask before such steps will ask.

## What stays private

Doctors (appointments, goals, medicines, the health card and the log), the Helpdesk, the AI features, sign-in,
devices, tokens and the home's join code are not tools, just as they aren't on the API.

## For developers

- The tools are made from `V1_ROUTES` in `server/src/routes/v1.ts`: adding a route there adds it to the API, the
  OpenAPI file, `/api-docs` and MCP at once. `name` becomes the tool name and the OpenAPI `operationId`.
- `server/src/routes/mcp.ts` speaks JSON-RPC 2.0: `initialize`, `ping`, `tools/list` and `tools/call`. Each POST is
  one message; there are no sessions and no server-sent events. Notifications get `202`.
- A tool error (a 4xx from the API) comes back as a result with `isError: true` and the API's message, so the
  assistant can read it and try again.
