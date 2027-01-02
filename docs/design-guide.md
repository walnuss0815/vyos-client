# Design guide

This guide says what a page looks like and how it behaves. Read it before
you build or change a page. How to build it (hooks, parts, the queue,
tests) is in [Development](development.md#how-to-build-a-page).

Each rule stands once. If a page needs an exception, add it to the rule
here, with the reason.

## Kinds of pages

Every page is one of these kinds. Pick the first that fits.

| Kind | For | Example |
|---|---|---|
| Table and drawer | lists of simple things | [NAT rules](../frontend/src/components/nat/NATRuleList.tsx) |
| Cards with a small table | entries with one list each, to compare | [Prefix lists](../frontend/src/components/policy/PolicySection.tsx) |
| Table and a page per entry | entries with lists of their own | [Containers](../frontend/src/pages/container/ContainersPage.tsx) |
| Settings form | single settings | [TFTP](../frontend/src/pages/service/TftpPage.tsx) |
| Service | a service that can be on, paused or removed | [NTP](../frontend/src/pages/service/NtpPage.tsx) |
| Overview | the live state of many things | [Live state of interfaces](../frontend/src/pages/interfaces/LiveStatePage.tsx) |
| Live data and actions | what happens at once, without the queue | [Container images](../frontend/src/pages/container/ImagesPage.tsx) |

Every page has this order, from top to bottom:

1. Header of the area: title, (i) and the main button on the right.
2. Tabs of the area, if it has several pages.
3. The state of the thing (only on a service or an entry page).
4. Lists, each in a section with its own title.
5. Settings last.

Example: the NTP page shows the switch bar, then the state of the time
sources, then the list of servers, then "Settings".

## Where things go

**State and configuration**

- The state of many things (all interfaces, routes, leases, neighbors) has
  a page of its own. It never shares a page with settings.
- The state of one thing or one service is on its own page, above the
  settings. Example: the VRRP status is above its groups.
- The live state never replaces the configuration. If it can't be loaded,
  an error says so and the rest stays usable.
- A service page starts with the switch bar (on, paused, off). The state
  comes right below it, and only while the service runs. A service that only
  consists of its entries, such as Dynamic DNS, has no switch bar: it runs
  while it has an entry.
- An overview has its refresh control in the header. A state inside a page
  has a "Refresh" button in its own section. Live columns in a table
  of the configuration refresh by themselves and have no button.

**The main button**

- A page with one list has its add button in the header at the top right.
  Example: "Add CA". Other sections of the page, such as "Settings", have
  no add button.
- A page with several lists has an add button in the header of each
  section. Example: "Add group" and "Add sync group" on the VRRP page.
  Firewall groups have one button for all sections, because the type is
  chosen in the form.
- On the page of an entry, the add button of a list stays in its section,
  also if it is the only list.
- A settings form has "Queue changes" at the bottom right of the form. A
  long form keeps its buttons in view.
- A button that is not the main one looks plain (`variant="default"`).
- Buttons of a row are icons with a tooltip, in this order: edit, disable,
  delete. Other buttons, such as move or download, come before these. A
  button that adds something may be text, also in the head of a card:
  "Add VLAN".
- An entry that can be disabled has the button for it in its row of a table.
  It asks first if that can lock the user out. Cards don't have it.
- A small button inside of a field, a card or a row is colored text
  (`variant="subtle"`). Example: "Reveal".

**Table, card or form**

- Use a table by default. It is short to read and can be sorted.
- Use cards only for entries that have a list of their own. Example: one
  card for each prefix list.
- Use a form for single settings. Show all fields at once, and never use
  tabs inside a form.
- Group many fields with a fieldset. Fold a group that is often empty.
- Add and edit an entry in a drawer, so the list stays visible.
- Use a page of its own for an entry with lists of its own. The drawer that
  adds it has what VyOS needs and what most people set at once. The page
  has everything.

## Tabs

- All tabs of an area are visible. There is no tab "More".
- On a desktop, tabs wrap into several rows. On a phone, they are one row
  that scrolls sideways. The tab bar never scrolls up or down.
- Put the common pages first and the rare ones last.
- A tab is one page of the same kind as the others. Example: in
  Interfaces, every type of interface is a tab.
- Tabs are links, so each has its own address, such as `/system/options`.
- The list of services stays a list, because there are too many for tabs.
  A service with several pages has tabs of its own and a link back to the
  list.

## Width

- A page is at most 1536 px wide. The same width on every page, so the
  layout does not jump when you change tabs.
- A form is at most 976 px wide.
- A line of text is at most about 80 characters, and the box of a warning is
  only as wide as that.

## Tables

- The first column is the name. A name never breaks into two lines.
- If a table needs more than 1536 px, it gets fewer or shorter columns.
  Example: put the MTU in the column "Link", and the peer group in
  "Remote AS". Test with long values, such as IPv6 addresses and
  descriptions, not with those of the mock router.
- What a merged or hard column means goes into its `help`, and the value
  that sits below another one is dimmed. Don't explain columns in the
  help of the page.
- Errors and drops of an interface are a badge or small text next to the
  state, not columns.
- A table switches to the compact layout by its own width, and only where
  it would otherwise scroll sideways. Then the details are below the name.
- A table never scrolls sideways at 1100 px or more. The only exception is the
  matrix of firewall zones: each zone is a column, so with many zones it scrolls
  in its own frame, and the names of the rows stay in view.
- A list that can have thousands of rows shows a part and has a filter.
- Mark values that are copied into the configuration, such as names and
  addresses, as monospace.

## Text

**(i) or visible text**

- An explanation goes behind (i): `help` for an area or a section, `hint`
  for a field.
- A page can have its own help. It replaces that of the area at the title,
  and has no links: name the place in words, such as "System > General".
- Visible text is only for:
  - warnings about lockout, data loss or security,
  - warnings that a change interrupts the connections of others,
  - what stops the next commit, or makes an entered value do nothing: in
    yellow, next to the field, and only while it is the case,
  - the reason why a button can't be used now,
  - results that are calculated from what was entered, such as the size of a
    pool,
  - conditions of an entry that the form can't show, in blue,
  - empty lists,
  - the steps of a setup, also what an option needs elsewhere.
- A choice between a few options may have one line below each of them, if the
  label can't say the difference.
- There is no intro text under the title.
- An explanation has one or two short sentences. Say only what the label
  does not say.
- Use your own words, not the help texts of VyOS.

**Names of buttons and titles**

| Action | Label |
|---|---|
| Add to a list | "Add rule" (a verb and a noun, the noun in lower case) |
| Change a row | "Edit" |
| Remove a row | "Delete" |
| Switch on a service | "Switch on" |
| Remove a service | "Remove" |
| Pause a service | "Pause", later "Resume" |
| Queue a form | "Queue changes" |
| Leave a form | "Cancel" in a drawer, "Reset" on a page |
| Undo a queued delete | "Restore" |
| Load again | "Refresh" or "Try again" |

- A drawer title is "Add source NAT rule" or "Edit source NAT rule 10".
- "Save" only means writing the configuration to disk. Never use it for a
  form. Never write "OK", "Yes" or "Submit".
- The menu and the tabs start each word with a capital letter, because they
  name a place: "Load Balancing", "Client Classes". Everything else, such as
  titles of sections, drawers and buttons, uses sentence case: "Add client
  class". Names of products keep their case: "WireGuard".
- A unit is in brackets in the label: "Lease time (seconds)".
- Errors say what to do: "Enter a name."

## Warnings and questions

**Warnings**

- What may be visible is under [Text](#text). Everything else goes behind (i).
- Use red when what was entered, or the button that was clicked, can cost the
  user access or data. Use yellow for the rest, also for a warning that is
  always there.
- Put the warning where it matters: next to the field, or above the form.
- Give a warning a title only if the text alone is not clear.
- The bars at the bottom of the page tell about problems of the router and
  the configuration. A page does not repeat them.

**Questions before an action**

- Queued changes need no question: the user can undo them in the queue.
  Deleting an entry that is still in use may ask first, because the commit
  would fail.
- Ask before what can't be undone, what interrupts connections, and what can
  lock the user out. Example: "Reboot", "Roll back", deleting an image, or
  deleting the address that this app uses to reach the router. "Ping" or
  "Check for updates" need no question.
- Restoring a backup and replacing the whole configuration ask with a checkbox
  on the page, because there is more to read than fits into a dialog.
- "Generate" asks before it replaces a key.
- The title is the question: "Delete VRF mgmt?". The text says what
  happens.
- Put "Cancel" on the left and focus it. The confirm button is on the
  right, and is red if it destroys something.
- The confirm button names the action: "Delete", "Reboot now". Not "OK".

## Queue and markers

- Every form has "Queue changes". Nothing is written to the router until the
  commit.
- A click on a checkbox or switch in a form queues nothing. The buttons of a
  table row to delete, disable and enable queue at once, and so do "Pause" and
  "Resume" of a service.
- A row that a queued change affects has a badge: "New", "Changed" or "To
  be deleted". The name of a row to be deleted is struck through.
- Switching a service off pauses it and keeps its settings. Removing it is
  a separate action with a question.

## Empty, loading and error states

- An empty list says "No source NAT rules yet." It has the add button below.
  Add a second sentence only if the list matters: "No NTP servers yet.
  Without any, the router's clock is not corrected."
- An empty live list says what was looked for: "No neighbors found." or
  "Nobody is connected."
- While data loads, the page shows a small loader. It does not show an
  empty table.
- If loading fails, the page shows a red message with "Try again", and
  keeps what the user has typed. Example: "Failed to load the VRRP status."
- If a service is off, its state says "Not running". It is not an error.

## Colors of states

| Color | Means | Example |
|---|---|---|
| Green | works, on, up, new | "Up", "Running", "New" |
| Yellow | paused, partly working, changed, look at it | "Paused", "Changed" |
| Red | failed, down, to be deleted | "Failed", "To be deleted" |
| Gray | off, unknown, neutral | "Off", "Not configured" |
| Blue | information that is neither good nor bad | "Update available" |

- A badge always has a word. Color never stands alone.
- Use only these five colors.
- A tunnel is "Up" in gray, because VyOS doesn't know whether the other side
  answers.
- The action of a firewall rule has the colors that people know from
  firewalls: accept is green, drop and reject are red.

## Phone

- Below 1024 px the menu moves into a bar at the top.
- A table shows the name and puts the other columns below it.
- (i) opens on tap.
- Check the page at 375 px wide.

## Keyboard and contrast

- Everything works with the keyboard, in a logical order. The focus is
  always visible.
- A drawer or a dialog puts the focus on its first field, and gives it back
  to the button that opened it when it closes.
- A button that only has an icon has a name for screen readers, such as
  "Edit VRF mgmt".
- Text has a contrast of at least 4.5:1. Borders of fields and icons have
  at least 3:1. This holds in light and in dark mode. Only disabled
  buttons may have less.
- A name that can't be changed is read-only, not disabled: users read it.
- A link goes somewhere. A button does something.

## Before you finish

Look at the page with the demo router in light, in dark and at phone width.
Check at 1100, 1280, 1440 and 1920 px that no table scrolls sideways.
