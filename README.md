<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/renderer/assets/brand/lzm_hauptlogo_offwhite.svg" />
    <img src="src/renderer/assets/brand/lzm_hauptlogo_navy.svg" alt="Lars Zumpe Medienproduktion" width="220" />
  </picture>
</p>

<h1 align="center">LZ Cable Planner</h1>


[![Release asset downloads (total)](https://img.shields.io/github/downloads/larszu/cable-planner/total?label=Release%20downloads&color=1D324F)](https://github.com/larszu/cable-planner/releases)

<sub>All GitHub release assets, including update and auxiliary files; not unique users.</sub>

<p align="center">
  <b>Broadcast and AV cable planning for macOS and Windows.</b><br />
  Draw the signal flow, get real cable lengths, and hand over every list the build day needs.
</p>

<p align="center">
  <a href="https://github.com/larszu/cable-planner/releases/latest">
    <img src="https://img.shields.io/badge/Download-macOS%20%7C%20Windows%20%7C%20Linux-1D324F?style=for-the-badge&logo=github&logoColor=white" alt="Download LZ Cable Planner for macOS, Windows and Linux" height="40" />
  </a>
  &nbsp;
  <a href="https://larszu.github.io/cable-planner/">
    <img src="https://img.shields.io/badge/Open%20in%20browser-web%20edition-5C6B85?style=for-the-badge" alt="Open the web edition" height="40" />
  </a>
</p>

<p align="center">
  <b>User manual:</b>
  <a href="docs/manual/LZ-Cable-Planner-Manual-EN.pdf">English (PDF)</a> ·
  <a href="docs/manual/LZ-Cable-Planner-Handbuch-DE.pdf">Deutsch (PDF)</a>
  <br />
  <sub>Read online: <a href="docs/manual/manual.en.md">manual.en.md</a> · <a href="docs/manual/handbuch.de.md">handbuch.de.md</a></sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png" />
    <img src="docs/screenshots/hero.png" alt="LZ Cable Planner — node-based canvas with devices, ports and routed cables" width="860" />
  </picture>
</p>

---

## Why LZ Cable Planner

- **Plan in signal flow, not in drawings.** Devices with real ports from 2,000+
  catalogue entries, each linked to its manufacturer datasheet — including
  projectors (Barco, Christie, Panasonic, Epson, Fujifilm), PixelHue and
  PIXERA media servers, and typical rental inventory.
  "Controlled via" in the properties panel lists the documented control
  protocols (serial with pinout, baud and network-bridge setup, or IP with
  port); values the manufacturer does not publish are marked as such.
  The properties panel shows only what fits the device: DMX and circuit for
  lighting, switching for devices with inputs and outputs, house connection
  once a building file is loaded. Empty sections collapse to one line
  ("Power consumption · not set +") below the filled ones; a section that
  already holds a value always stays visible. The sections sit in three fixed
  groups (device · technical · location & stock); replace, save to library,
  print and the device tools live in the ⋯ menu next to the device name.
  Live operation — camera head, Green-GO live, test pattern, live view and
  scopes of a stream — is not in the properties but in the control at the
  device: *Control* in the properties, a double-click on the device or its
  context menu.
  A new cable starts with the type and length of the last cable drawn
  between the same connectors; its name stays empty and the label shows the
  type. A cable runs from an output to an input, whichever end you start at;
  input to input or output to output is still created, with a note in the
  cable dialog; network ports and patch panel sockets work both ways.
  To bundle cables, select the cable whose route the others should follow,
  Shift-click the others (or *Select for bundling* in the cable's context
  menu) and press *Bundle* in the toolbar: they run in parallel along that
  route, each entering and leaving at its own port.
  Three or more cables between the same two devices are drawn as one tight
  strand that fans out to the ports (*View → Parallel cables as one strand*,
  on by default). A click on the strand selects all its cables; Alt-click or
  a click near a port selects a single one, which then shows its own route.
  A cable you routed elsewhere by hand keeps its route.
  Library categories can have subcategories (Audio → Lautsprecher).
  The plan check tests the amplifier load per channel from impedance and
  power data.
- **Real cable lengths.** Put the floor plan under the canvas, calibrate it, and
  lengths follow the drawn route — split into the stock lengths you own.
  The plan can be an image or a PDF (pick the page), cropped to the part you
  need, and each floor can carry its own plan — so can each room: drop the
  file onto its frame or right-click the frame → *Insert floor plan*. A
  dropped file says *Added as room plan* with *Use as floor plan instead*,
  one click (and one undo) away.
  Calibrating a room plan with two points brings it to the canvas scale.
  GDTF/MVR import brings in fixtures with DMX modes, connectors and
  addresses from a lighting plan.
- **The building itself (module *Building*, off by default).** *Tools →
  Building…* keeps what stays when the show leaves: floors and rooms under
  the building's own names, connection points (feed or outlet, fuse, RCD
  type, continuous rating only where the building states one),
  distribution boards and circuits (*what trips together?*; for outdoor
  events each board carries rated current, meter number, set-up status,
  a note such as a fuse change and its adapters — *Print notice…* makes
  the sheet for the electrician on site), cable routes
  with their fill, house runs with end panels and cores (free / used is
  derived from the plan's cables), switch points, and the KNX / DALI /
  Crestron control hooks — KNX group addresses can be read from the ETS
  CSV export. Files of the former LZ Facility Planner (`.avfacility`, v1
  and v2) load completely and can be written back. The plan check, the
  house connection of a device and the house run of a cable read the same
  building. Defects that came in with a building file are listed under
  *Defects* and become notes with one click.
- **Zones for handover:** right-click a frame to zoom to its content, align its
  devices left to right (cables stay attached, grid and labels are kept, one
  undo step) or export just that zone as PNG, JPG or PDF; the PDF adds the
  zone's patch list on a second page, PNG and JPG save it as a CSV next to the image. For CAD use the DXF export (R12 ASCII,
  opens in AutoCAD/DWG-capable tools; DWG itself is not written).
- **Rooms, floors, risers, 3D.** Every cable end reads *floor · room · device ·
  port*; the signal path shows the whole chain through plates and house runs.
  A room carries a room number and an address; with an address set, the
  inspector shows an OpenStreetMap map (no API key; offline it falls back to
  a link that opens the map in the browser).
  Right-click a room → *Reassign identifiers* numbers its devices by kind
  and room (*CAM 101*, *MIX 201*); short names set by hand stay.
  Floor boxes come from the library (*Floor boxes*) and connect like a wall
  panel: socket on top, house run below. In *Building 3D* they lie on the
  floor, and every device or floor box can be dragged there; the move lands
  on the canvas. *See inside* opens the walls and ceiling, and every device
  carries a sign with its short name that faces the camera. Each floor's
  plan (PDF or image) lies under the rooms of its floor, exactly where it
  sits on the canvas; *Plans* hides them. *File → Import IFC building*
  takes floors (with height) and rooms (name, room number, footprint) from
  an architect's IFC model; each room becomes a frame on its floor, and a
  second import of the same model adds only what is new. The same model can
  show as a see-through shell (walls, slabs, windows, doors) around the
  rooms: tick it in the import, or *Building 3D → IFC model…*. The file is
  linked (path relative to the project), not copied; *Pack into project*
  copies it to `Modelle/` next to the project for handing on. Hidden floors
  hide their part of the shell, *See inside* drops the ceilings. Under *Single
  cables* each cable is a tube in its signal colour with its catalogue
  diameter; click it, then the floor or a wall, to route it through the room
  — the length along that route is what the length estimate and the BOM use.
- **Sun on screens and cameras.** Mark the walls with windows in the room
  properties (top, right, bottom, left as on the plan). *Building 3D → Sun*
  takes the room's address, a date and a time slider and lists when direct
  sun falls through those windows on a monitor, LED wall or screen, or into
  a camera's picture (with its pan and angle of view from the camera plan);
  hit devices glow with a ray towards the sun. *North (°)* says where north
  points on the plan. No ray tracing: neighbouring buildings, trees and
  blinds are not known. The window band is assumed from 0.9 to 2.4 m —
  unless the IFC shell is shown: then the model's real windows count for
  the rooms it has windows for.
- **Notes and defects on site.** *Notes* (toolbar, also in the command
  palette) lists every point with title, details, photos, assignee, due date
  and status — all optional. *New note* attaches to the selected device,
  cable or room; *Set spot in plan* pins it with one click on the canvas,
  and it shows as a pin in *Building 3D* too. *Export BCF* / *Import BCF…*
  exchange the points as a BCF 3.0 file with BIMcollab, Dalux or Solibri:
  for rooms from an IFC import the viewpoint selects the IfcSpace and the
  camera looks at the spot in model coordinates; points that come back keep
  their place here and bring status and comments along. On the phone the
  report dialog lists open notes to tick off, and an accepted *Problem*
  report becomes a note. Open notes appear in the defect list of the
  acceptance sheet.
- **Racks side by side as one set.** In the rack builder, *Add rack alongside*
  turns a rack into a rack set: each rack keeps its own height and depth, the
  strip above the elevation shows all of them and picks the one you edit
  (double-click renames), the 3D view shows the whole set, and the set is
  saved, placed and exported as one unit — on the canvas each rack becomes
  its own rack instance named *set · rack*.
- **Flypacks and workstation cases.** *Housing* puts every rack of the set
  into a case: shock rack with front and rear lids, flypack workstation with
  monitor lid and work surface, compact production workstation. Height and
  rail-to-rail depth follow the case, the facts line shows outer size, lids,
  usable monitor space and drawers, the 3D view draws the case around each
  rack, and the conflict list flags devices deeper than the rails and racks
  taller than the case. Dimensions are the ones published for one real
  product per form, linked as the source.
- **A sheet you can hand over.** The plan PDF carries a title block bottom
  right — project, plan name, project date, print date, sheet format (A3,
  A1 …), revision, logos, state code — and a border grid (1–4 / A–C) to point
  at a spot on the sheet. Frame colours stay in print. Rows and grid can be
  switched off per project.
- **Card frames (openGear and others).** Drag a card from the library onto a
  frame on the canvas, or onto a slot in the frame's *Card slots* section.
  The card's rear-module ports appear on the frame, grouped by slot, and are
  cabled like any other port; removing the card removes its cables. Slot
  count, double-width cards, card system and the power supply budget are
  checked, and an overloaded frame shows up in the plan check. The library
  brings the Ross OG3-FR (one or two power supplies) and openGear cards from
  AJA, Ross and Blackmagic, each with its datasheet.
  checked, and an overloaded frame shows up in the plan check.
- **One unit, placed many times.** Select devices, *As group*, and place the
  group as often as needed (breakout rooms, camera positions). Change one
  copy, save it under the same name, and the plan offers to apply the new
  state to the other copies: ports, missing devices and the cables between
  them. Names, positions and cables to the outside stay; nothing is deleted.
- **Every list for the build day.** Pull list, patch list, termination list,
  BOM, patch sheets, faceplates, acceptance record, QR labels — one report
  editor, preview equals export. The installation handover hands every
  list out three ways from the same table: CSV as backup, a laid-out PDF
  with bookmarks and a linked table of contents, and an Excel workbook with
  styled header, column widths, frozen header row and filters.
- **Connectors as parts, not names.** A cable end can carry a connector from
  the connector catalogue (part number, manufacturer, poles, gender,
  datasheet); its assembly — contacts per pole chosen by conductor size,
  locks — lands in the BOM, so the small parts are on the order.
- **Does it still fit the duct?** Give cables an outer diameter (per cable
  type or per cable) and a pathway a duct size: the cable shows the packed
  cross-section of its pathway, bundle diameter and fill against the NEC
  limit, and the plan check warns when a pathway is over it.
- **Wire to pin.** Each cable carries its pinout — wire, pin at both ends,
  signal — taken from a standard (XLR3 per AES14, DMX512, RJ45 T568A/B) and
  free to deviate, and prints an assembly sheet per connector end.
- **What was on that loom.** Braided sleeve, corrugated conduit, cloth tape
  and heat shrink per section of a cable, drawn along the route and counted
  with length in the BOM.
- **Patch panel labels.** The network analysis prints label strips for every
  patch panel at 1:1 (RJ45 24-port, blocks of 12, D-series 16) showing the
  device behind each port, exports them for Brother P-touch or Dymo, and
  checks panels against the rack builder: panel not in a rack, empty panel,
  uneven front/rear, cable on a blank, switch port bypassing the panel.
  The patch panel builder arranges keystone modules in rows (columns per
  row), numbers the labels in series (prefix and start) and warns about
  duplicate labels; the 3D rack view draws the same layout.
- **Drum micing in a few clicks.** Pick a technique preset (minimal, Glyn
  Johns, Recorderman, full close-mic) and a subsnake size: channels are
  patched to the subsnake in order, with patch list and cable-end labels
  (P-touch/Dymo CSV) ready to export.
- **Projection & display calculator.** Screen size from diagonal and aspect,
  mounting height, throw distance from throw ratio, lens shift (datasheet
  convention, ±50 % = lens at the image edge) and viewing distances (THX 36°,
  SMPTE 30°, 6 × image height) — with a dimensioned 2D side/front plan and a
  3D view. LED-wall resolution from pixel pitch in the same dialog.
- **Control at the device.** ATEM multiviewer and audio, Videohub routing
  (also typed as a quick patch like `i1o4o7`, live with read-back),
  PTZ cameras through the LZ Camera Bridge (joystick, presets, the shots
  planned in MultiCam driven and stored in the head, one offset on site, live
  picture and a video wall), and Green-GO intercom channels live over OSC —
  each in the properties of the device it belongs to, not in a separate tool.
  ATEM input names can follow the Videohub routing: when a hub output that
  is cabled to an ATEM input is switched, the input takes the name of the
  routed source.
- **Inner view of switchers and routers** (module, off by default). Double-click
  an ATEM Constellation or a Videohub to open its blocks as a second canvas
  layer. On a switcher you route M/Es, keyers, SuperSource boxes, media
  players and aux, and the path through the device is traced up to PGM.
  Stills go in with *Load image…* or drag and drop on the media player or the
  media pool, in the browser as well. The *Desk* view runs the switcher
  against a simulation (Cut, Auto, T-bar, mix/dip/wipe, keyers, DSK, aux,
  macros, SuperSource boxes) and draws the resulting PGM, aux or multiviewer
  picture from test patterns and the loaded stills. Each input takes its own
  image (*Image…* or drop a PNG/JPG, or a video whose frame is used) instead of
  its test pattern, and keyers key over the pixels: luma with clip, gain and
  key source, chroma with hue and range — so a key can be tried with real
  pictures. With LZ Scopes running (this computer or one named under *Live
  inputs*, port 4192), an input can also take a live feed (*Live…*): whatever
  LZ Scopes captures — DeckLink, AJA, NDI, ST 2110, screen, file, test
  pattern — arrives as a named MJPEG feed and is keyed live. On a router you get a matrix with locks, take and salvos; an output can follow another one (a monitor next to programme), and candidate lists limit the sources per output and, under *Operate as*, per panel or operator. On an ATEM, the setup file from ATEM Software Control loads into the plan
  and saves back with only the known values changed; the rest of the file
  stays byte for byte. In the desktop app the inner view can be offered on the network
  as an ATEM (UDP 9910) or Videohub (TCP 9990) emulator, so Companion can drive the plan (localhost by default); Auto and the T-bar run as a timed transition with the plan’s rate. The ATEM emulator sends the complete initial state of a real ATEM 2 M/E Constellation HD (multiviewer, keyers, media pool, macros, Fairlight audio), scaled to the plan; whether ATEM Software Control accepts it is still to be checked in the app (see `docs/atem-pruefstand.md`). Block
  counts and limits come from the datasheet, with the source linked.
- **NMOS.** *File → Export NMOS* writes the plan as IS-04 resources (nodes,
  devices, flows, senders, receivers with stable UUIDs), the planned
  connections and router salvos as IS-05 bulk requests (following outputs included; a source outside an output’s candidate list is reported instead of exported), the ATEM audio matrix
  and router audio levels as IS-08 channel maps, and every switcher and router
  as an MS-05-02 block tree. *File → Import NMOS registry* turns an IS-04
  registry response (JSON file, or the Query API in the desktop app) into an
  inventory after a preview. Checked against the official AMWA schemas.
- **Signals for an auto director.** *File → Export signals for the auto
  director…* reads from the cabling which camera arrives on which switcher
  input (through converters, patch panels, routers and radio links), which
  multiviewer tile shows it, which audio channel at the computer carries which
  microphone and which intercom channel its operator listens to. The result is
  an `avplan-regie` file; whatever the plan does not state clearly is left out
  and listed in the dialog with the reason. Claude reads the same map with
  `camera_signal_map`.
- **IP media networks (ST 2110, red and blue).** Switches that are cabled to
  each other form one network; a device belongs to it by its cable or by the
  switch named at its interface. From that the plan check knows which
  receivers a sender can reach, reports senders without a receiver, receivers
  without a sender, networks without an IGMP querier, clashing multicast
  groups, and links that carry less than the flows crossing them. The PTP
  path runs from each declared clock through the switches (leader and
  follower per link, switches without a PTP role, devices on another domain
  than their clock). Flows are counted per device against an optional limit
  (channels or licence), so a gateway that is asked for more than it carries
  shows up. *File → New from template → IP control room (ST 2110)* opens a
  worked example with both networks, clock, gateways and three breakouts.
- **Scopes at the device.** Waveform, vectorscope, parade and histogram
  ([LZ Scopes](https://github.com/larszu/lz-scopes)) live from a device's
  RTSP, RTMP, SRT, HLS or MJPEG stream: *Scopes* next to the stream in the
  properties, *Measure signal* on a cable, *Compare scopes* for a selection of
  cameras, an optional live waveform under the device (off by default). Test
  patterns borderless on a screen of this computer, from the display in the
  plan. Desktop app with [ffmpeg](https://ffmpeg.org/) installed.
- **Live view at the device.** *Live view* next to a stream in the
  properties, and *Live* in the preview tile under the device on the canvas,
  play the stream while they are open and show whether the device answers
  (connecting, live with size and frame rate, or why not). Desktop app:
  RTSP, RTMP, SRT, HLS and MJPEG in the local network, through ffmpeg.
  Browser: HLS where the browser plays it natively, MJPEG and WebRTC (WHEP);
  an https page cannot load an http stream, and the view says so.
- **Wireless channels.** Per channel: transmitter, capsule, manufacturer band
  (Sennheiser ew G4, EW-D, EW-DX, Digital 6000; Shure ULX-D, QLX-D, SLX-D,
  Axient Digital; Sony UWP-D, DWX; Wisycom MTP61 — ranges from the
  manufacturers' spec sheets), frequency and
  occupied bandwidth; the carrier-spacing check takes the bandwidth into
  account. Pick a country to open its frequency table (DE, AT, CH, NL, FR,
  UK, US — each row with its official source, e.g. BNetzA Vfg. 37/2026,
  Ofcom IR 2030) and see which channels fall outside it. Export the
  list as CSV or print it / save as PDF.
- **LED walls.** Panel types, grid, weight, power and sending-card ports per
  wall, a numbered pixel map, and the source crop: enter a source resolution
  (1920 × 1080 by default) and get the centred X, width, Y and height to type
  into the processor so the source fills the wall undistorted; tap a value to
  copy it. The crop idea follows
  [LedCropCalc](https://github.com/fiverecords/LedCropCalc).
- **Documents.** *Tools → Documents…* keeps datasheets, test reports, quotes
  and configuration files with the project, in a folder beside it. Each file
  belongs to the installation, a cable, a device, a device type or a room,
  carries tags, and PDFs and images have a preview. The status bar counts
  them; the attachment index goes into the handover.
- **Conversions (as-is / target).** *Tools → Create target state…*, or in a
  room's properties or right-click menu *Create target state for this room*,
  keeps the current plan as **as-is** and makes the open plan the **target**.
  A bar above the canvas switches between the two (both stay editable), opens
  the **conversion list** — what to remove, re-patch, relocate, add and
  otherwise change, limited to the room if one was chosen — exportable as CSV
  and PDF with the fingerprints of both states, and *Accept target* after the
  work: the target becomes the plan and an as-built revision, the old as-is
  stays in the revision history. Both states are ordinary revisions
  ([concept](docs/konzept-ist-soll-umbau.md)).
- **Rental software.** The Rentman link reads projects, equipment and folders,
  and writes the planned material back into a `CablePlanner` group of the
  Rentman project. Adding does not reserve anything in the warehouse, so that is
  a separate button with a confirmation: Rentman then updates the reservations
  of the whole project. Built against the Rentman Open API 1.23.0; every path is
  checked against the published specification by a test, because a 403 on a
  path that does not exist looks exactly like a permissions problem. The API
  has no file upload, so *Save plan as PDF for Rentman* writes the file with
  the project number in its name and tells you where to attach it.
  **Not on Rentman?** *File → Compare plan against a reservation* reads the
  reservation live from easyjob, HireHop, OnRent Events (formerly Current RMS)
  or Flex — set up under *Settings → Integrations* — or takes a CSV from Excel
  and any other system, and runs it through the same comparison: what the plan needs and the
  reservation does not have, what is reserved and not needed, and where the
  quantities differ. Lines that do not count (comments, set contents,
  cancelled, options) are named, not dropped. Nothing is written back.
- **On site.** Phones join by QR code, tick off work and send photos back into
  the plan. Photos attach to a single device or to its device type (shown on
  every device of that type), to a room, or to a mark in the plan that opens
  the photo on click; adding one to a device asks whether it also applies to
  the type. Each photo carries a caption and its date, and the photo
  documentation (by room, device and cable) goes into the handover.
- **Together.** Live co-editing over WebRTC, optional cloud copy with revisions,
  a shared device library across the planner suite. Cloud saving, share links,
  the TURN relay and the MCP connector are the device library's Pro package
  "Cloud" (5 € a month or 49 € a year, no VAT under § 19 UStG,
  https://devices.zumpelars.de/pro). Without it the app shows a calm "Pro
  needed" note, live collaboration falls back to the public relay or the LAN,
  and existing cloud projects stay readable and downloadable.
- **Cable by voice.** The *Voice* button in the canvas toolbar takes a
  sentence such as "SDI 1 from the ATEM to the NEC in the foyer" or
  „Kamera 2 auf den Mischer, Eingang 2" (German and English, several cables
  separated by a full stop). It is matched offline against the device, port
  and room names in the plan — typos like "Foxer" still find the foyer — and
  shown as a preview first: ambiguous devices and ports are picked from a
  list, an occupied input is only replaced when ticked. When no cable fits both
  connectors (SDI to HDMI), *Insert converter* is pre-ticked: a matching
  converter from the library, or a generic one with exactly those two
  connectors, is placed between the devices and cabled on both sides. A
  device the plan does not have yet ("the projector") is offered from the
  library and placed on *Connect*. Devices, converters and cables are one
  undo step. In the desktop app, speak through system dictation into the
  text field (macOS: press Fn twice, Windows: Win+H); the microphone button
  appears only in browsers whose speech recognition works. Spoken German is
  taken as it comes out of dictation: hesitations and self-corrections
  („Kamera 2, äh nee, Kamera 3"), „auf'n Mischer", „HDMI raus", split or
  misheard names („Video Hub", „aus Gang 3"), the label on a device
  („Kamera 2" in the subtitle) before its model number, a named output such
  as *Multiview*, and an end without a signal word picks the port that fits
  the other end without a converter (and never a sync or control port).
  `tests/sprachKabelEchteSaetze.test.ts` runs 20 such sentences against
  real catalogue devices, typed and as local Whisper transcripts
  (`node scripts/sprache/transkribieren.mjs anna|lars`), down to the cables
  in the plan.
- **Complete a plan from documents.** *AI plan generation* (command palette
  or menu) takes block diagrams, IP lists, bills of material, floor plans and
  other `.cableplan` files by drag & drop — PDF, Excel, CSV, images. The
  selected AI provider (Settings → AI) reads them together with the open
  plan and proposes only what is missing: new rooms, devices with ports, IP
  addresses and serial numbers, cables. Empty fields of existing devices are
  filled; a value that differs from the plan is listed as a warning and the
  plan's value is kept. Rooms grow to fit their new devices and the rooms
  below move down with their contents. Everything shows as a preview first
  and goes in as one undo step; each new device and cable names the document
  it came from. Without documents the dialog builds a new system from a
  plain-language description.
- **Edit the open plan by instruction.** With devices in the plan, the same
  dialog takes an instruction instead — e.g. *"Lay all cables from Camera 1
  to the switcher along the selected cable, slightly apart"*. The canvas
  selection is part of the request ("this cable"). Possible edits: lay
  cables in parallel along a lead cable, reconnect a cable end, move or
  rename a device, remove a cable, add a cable between existing devices.
  The changes are listed under *Proposed changes*; nothing is written
  before *Apply*, and *Apply* is one undo step. If the instruction needs
  new devices, the dialog builds them as before.
- **AI without the cloud.** Settings → AI → *Local (Ollama)* sends every AI
  request to an [Ollama](https://ollama.com) server on your machine or in
  your network (port 11434) instead of Gemini, Claude or OpenAI: no key, no
  cost, no data leaving the network, no web search. Default model
  `gemma4:26b` (`gemma4:e4b` in the *economical* mode); any model from
  `ollama list` can be entered. For the browser version, start Ollama with
  `OLLAMA_ORIGINS=https://larszu.github.io`.
- **Ask Claude.** A local MCP server answers questions about the open plan.
  With write access switched on, Claude can build a system without touching
  the UI: library devices (`search_library`, `add_device`), custom devices
  from port groups (`create_device`), cables one by one or in batches
  (`connect_ports`, `connect_many` — exact port names, input to input
  refused, reversed pairs flipped, occupied inputs only with `replace`), rack
  heights and racks (`set_rack_units`, `arrange_rack`), device fields from a
  customer list — IP, subnet mask, management VLAN, serial number, notes —
  one by one or in batches (`set_device`, `set_devices`; credentials stay in
  the UI), rooms and floors (`list_locations`, `list_floors`,
  `create_location`, `set_location`, `delete_location`, `place_in_location`,
  `create_floor`, `set_floor`; room number and address included; an ambiguous room name is
  refused), and a
  check against a cable list (`verify_cabling`). Each write call is one undo
  step. `get_selection` tells Claude what is selected on the canvas;
  `edit_plan` proposes edits to the existing plan (lay cables along a lead
  cable, reconnect, move, rename, remove, add — "selected" means the canvas
  selection). These show in the planner as *Proposed changes* and only apply
  when you confirm.
- **Connecting Claude.** *Settings → MCP* starts the server on
  `http://127.0.0.1:4187/mcp` (port changeable there; if it is busy, a random
  one is used and the tab says so). The on/off and write switches are
  remembered across restarts, so a client set up once keeps working. The tab
  copies the ready `claude mcp add --transport http cable-planner … --header
  "Authorization: Bearer …"` command, a `mcpServers` JSON block, and a `curl`
  call for sessions that cannot load a new server:
  `curl -s http://127.0.0.1:4187/mcp -H "Authorization: Bearer <token>"
  -H "Content-Type: application/json" -H "Accept: application/json,
  text/event-stream" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
  (`tools/call` with `{"name":…,"arguments":…}` works the same way).
- **Offline first.** One JSON file per project, secrets in the OS keychain.
- **Central project number.** If the plan file lies in a folder (or below one) with a `.lzm-projekt.json` marker, the number in it (`2026_NNN`; the old `P2026-NNN` format is still read) is filled into *Project no.* on open and save. It shows in the title block and the exports. An existing entry is never overwritten, and no network is needed.
- **Calm by default.** One single-line toolbar over the plan: defaults,
  frame, selection tools and the layer chips (with the cable count per
  layer, double click to solo); everything else sits under
  *More*. Devices are neutral cards with their colour as a thin edge.
  Devices and frames resize the same way: select one and drag a corner or
  edge (snaps to the grid, Shift keeps the proportions and on a device
  scales text and ports with it, Esc cancels, double-click a grip for the
  default size). A device never gets smaller than its ports need; one drag
  is one undo step.
- **One way in.** The first start asks once what you plan (show, fixed
  install, rental — optional, it only switches the matching modules on) and
  offers a new project, the example project or opening a file. A five-step
  tour follows; it stays under *Help*.
- **Find any function.** `Ctrl/⌘+K` opens the command palette: every tool and
  dialog with a one-line description, found by title, description or
  synonym in English and German (*label* or *Etikett* finds the QR labels).
- **Shortcuts at a glance.** Press `?` (or *Help → Keyboard shortcuts*) for a
  virtual keyboard — QWERTZ in German, QWERTY otherwise, ⌘/⇧ on a Mac —
  with every assigned key highlighted; hover or click a key to see its
  actions. Keys reassigned in *Settings → Hotkeys* show up here as assigned.
  The list view stays one click away.
- **Light and dark.** A neutral interface with the brand blue as the only
  accent. *Auto* follows the system; *Light* and *Dark* are one click away
  with the theme button in the header, in *Settings → Appearance* or the
  *View* menu, and the choice is kept.

## Screenshots

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/properties.png" alt="Device properties panel" width="420" /><br /><b>Device properties</b></td>
    <td width="50%" align="center"><img src="docs/screenshots/atem-multiview.png" alt="ATEM multiviewer layout editor" width="420" /><br /><b>ATEM multiviewer</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/export.png" alt="Export and print hub" width="420" /><br /><b>Export &amp; print</b></td>
    <td width="50%" align="center"><img src="docs/screenshots/bom.png" alt="Cable bill of materials" width="420" /><br /><b>Cable bill of materials</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/camera-control.png" alt="Camera control at the device: bridge, control path, joystick, zoom curve, planned shots" width="420" /><br /><b>Camera control at the device</b></td>
    <td width="50%" align="center"><img src="docs/screenshots/rack-3d.png" alt="3D view of the example rack" width="420" /><br /><b>Rack in 3D</b></td>
  </tr>
</table>

## How it compares

| | **LZ Cable Planner** | WireCAD | D-Tools SI | Visio / draw.io |
| --- | --- | --- | --- | --- |
| Price | **Free to use** (Pro edition planned) | ~$1,500–4,500 | $1,000s / yr | Subscription / free |
| Platforms | **macOS + Windows + web** | Windows | Windows + SQL Server | Windows / web |
| File format | **JSON, git-diffable** | Proprietary | Proprietary | VSDX / XML |
| Broadcast-aware (connectors, BOM, patch sheets) | **Yes** | Yes | Partial | No |
| ATEM / Videohub | **Yes** | No | No | No |
| PTZ presets from the plan, Green-GO live | **Yes** | No | No | No |

Full comparison: [`docs/comparison.html`](docs/comparison.html).

## System requirements

| | |
| --- | --- |
| macOS | 12 Monterey or later, Apple Silicon and Intel (universal app, `.dmg`) |
| Windows | 10 or later, x64 (installer or portable `.exe`) |
| Linux | x64 and arm64, `.AppImage` or `.deb` (needs `libsecret-1-0`). Built on Ubuntu 22.04; Electron lists Ubuntu 18.04, Debian 10 and Fedora 32 or later |
| CPU, memory, graphics | no defined minimum, not tested. On Windows hardware acceleration is off (software rendering); the 3D views use WebGL |
| Additional hardware | none. ATEM, Videohub, cameras and intercom are reached over the network, only for control |

The macOS and Windows minimums follow from the bundled Electron version (42).

## Product and release provenance

Production renderer builds write `dist/renderer/lz-provenance.json`. It is a
passive origin marker, bundled with the renderer; no network request, tracking,
customer identifier, or license check is required. The schema identifies the
product, package version, Git commit/tree (if available), whether tracked files
were modified, and SHA-256 fingerprints of a small explicit set of public
project screenshots and license/notice files. These are fingerprints of the
bytes, **not** claims to own third-party equipment images or dependencies.
Missing Git information is marked unavailable rather than invented. The manifest
is not a signature and cannot on its own prove copying or authenticate a release.

For archiving an existing authorised build, make and verify a separate manifest
of the named installer/update assets (not arbitrary files in a user folder).
It reuses the product manifest produced during the renderer build, not a newly
claimed source revision. Use a fresh manifest filename (existing files are not
overwritten):

```bash
npm run provenance -- release release release/lz-release-provenance.json
npm run provenance -- verify release release/lz-release-provenance.json
```

Use the same source revision that built the assets, keep the original manifest
with the independently backed-up release, and retain the historic license and
third-party notices. The verifier detects changed, missing and unexpected
recognised release assets; unrelated files are ignored. No original artifact or
license is modified. This pilot does not upload/package new Pro installers or
change the signing, update, or pricing policy. See [#1592](https://github.com/larszu/cable-planner/issues/1592).

## Updates

*Help → Check for updates…* On Windows (installer) and Linux the app downloads the update and installs it on restart. On macOS and in the portable Windows edition it does not replace itself; it names the new version and opens the release page instead.

Updates come from the GitHub releases of this repository (`publish` in `electron-builder.js`, `electron-updater`).

**If something crashes.** When the renderer process dies, the app asks *Reload* or *Quit* instead of leaving an empty window; *Reload* restores the last autosave. Errors caught inside the interface show an error page with recovery. Both are written to `renderer-error.log` in the app's user data folder.

## Build from source

Requires [Node.js](https://nodejs.org/) 20+.

```bash
npm install
npm run dev     # Electron with hot reload
npm test        # vitest + guards
npm run build   # renderer, main, preload
npm run dist    # installers for macOS / Windows
npm run ios:sync       # build + Capacitor sync for the iPhone/iPad app (macOS, Xcode)
npm run ios:open       # open the Xcode project — see docs/ios.md
npm run perf:leerlauf  # idle CPU on a 300-device/500-cable plan (CP_URL, CP_CHROME)
```

AI and review tools (none of them needs a key when a local Ollama runs):

```bash
npm run uebersetzung:check   # every t('key','English') has a German entry (CI gate)
npm run uebersetzen          # fill missing German entries with a local model, placeholders checked
node scripts/uebersetzer/luecken.mjs --pruefen 50   # chrF of a model on 50 existing entries first
npm run sicherheit:check     # Semgrep, severity ERROR (CI job `sicherheit`, needs semgrep)
node scripts/issues/triage.mjs --tage 14            # possible duplicate issues (TF-IDF), --ki for labels
node --experimental-strip-types --import ./scripts/register-endungen.mjs \
  scripts/ki-bench/lauf.mjs --modelle lokal:gemma4:26b,claude:claude-haiku-5-5
                             # port answers of each model vs. 12 datasheet-checked catalog devices
```

Endpoints and keys are read from the environment (`UEBERSETZER_URL/_MODELL/_KEY`,
`KI_URL/_MODELL/_KEY`, `OLLAMA_URL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
`OPENROUTER_API_KEY`); each script's header lists its options.

In a worktree, symlinking the main checkout's `node_modules` is enough:
`vitest.config.ts` allows the resolved link target, so `?url` imports (zxing
wasm) load. Tests use at most half the CPU cores and a 60 s timeout, so several
worktrees can run `npm test` at once.

LZ Scopes is vendored under `src/renderer/vendor/lz-scopes/`
([VENDOR.md](src/renderer/vendor/lz-scopes/VENDOR.md)). Update it with
`npm run scopes:sync -- --upstream ../lz-scopes`; `npm run scopes:check`
reports drift from the commit pinned in VENDOR.md (CI job `scopes`). A daily
workflow (`scopes-sync.yml`) syncs to upstream `main` on the branch
`chore/lz-scopes-sync`, runs the gates and reports in the issue
“lz-scopes: Vendor nachziehen”.

Contributing, maintainer notes and conventions: [CONTRIBUTING.md](CONTRIBUTING.md).
Architecture: [docs/architecture.md](docs/architecture.md). Everything else in
`docs/`: [docs/README.md](docs/README.md).

Built with Electron, React 19, TypeScript, React Flow, three.js, Zustand and Vite.

## Author & support

Built and maintained by **Lars Zumpe** — Lars Zumpe Medienproduktion.
If the planner saves you time on your next show:
[PayPal](https://paypal.me/larszumpe). Donations are optional; the app stays
free to use.

## FAQ

**Is LZ Cable Planner free?**  
Using the officially published builds is free, including for commercial work such as planning your own productions. The licence is proprietary: redistribution and derived works are not permitted, and the source code is public to read but not open source.

**Is there a Free and a Pro edition?**  
The app already knows the line, but **every function is free to use until sales start** — nothing is locked today; Pro functions only carry a quiet "Pro" label. Free will be drawing, the built-in catalogue, cable list and one project (one "New project" or "New from template"; opening, importing, saving and exporting never count). Pro adds every further new project, the shared device library, building your own racks and the Rentman link; more Pro functions follow. Existing projects always stay open, editable and exportable. The licence is an offline-checked file (Help → Licence…), no account; details in the manual, chapter "Licence and edition". Developers preview the later behaviour with `LZ_LIZENZPFLICHT=1 npm run dev`.

**How is it different from drawing in Visio or CAD?**  
LZ Cable Planner plans in signal flow instead of drawings: devices carry real ports from a catalogue, cables run from output to input with real lengths, and patch lists, BOM and labels are generated from the same plan. It also controls ATEM multiviewers and Blackmagic Videohub routing, which general drawing tools do not.

**Which devices are in the catalogue?**  
The catalogue has 2,000+ entries with real ports, each linked to its manufacturer datasheet. It includes projectors (Barco, Christie, Panasonic, Epson, Fujifilm), PixelHue and PIXERA media servers, openGear cards and typical rental inventory.

**Can I export a patch list or cable labels?**  
Yes. Pull list, patch list, termination list, BOM, patch sheets, faceplates, acceptance record and QR labels come from one report editor. Lists export as CSV, as a PDF with bookmarks and as an Excel workbook; patch panel labels can be exported for Brother P-touch or Dymo.

**Does it work offline?**  
Yes. The app is offline-first: each project is one JSON file on your machine and secrets are kept in the OS keychain. A web edition is also available in the browser.

## License

Proprietär — © 2026 Lars Zumpe, alle Rechte vorbehalten. Nutzung der veröffentlichten Builds ist kostenlos; Weiterverbreitung und abgeleitete Werke sind es nicht. Siehe [LICENSE](LICENSE). The source code is publicly viewable.

Die gebündelten Fremdpakete behalten ihre eigenen Lizenzen; deren Texte und
Copyright-Hinweise stehen vollständig in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (erzeugt von
`scripts/generate-notices.mjs` aus dem Produktions-Dependency-Baum, `npm run notices`).
Jedes Installationspaket enthält diese Datei und `LICENSE.txt` im Ordner `resources/`.
Das Windows-Installationsprogramm zeigt eine Lizenzseite mit
[`build/LICENSE-ENTWURF.txt`](build/LICENSE-ENTWURF.txt) — ein Entwurf, nicht die
geltende Fassung; maßgeblich ist [LICENSE](LICENSE).

### Protected commercial channel / Geschützter Vertrieb

Protective desktop candidates do not query or install public GitHub updates. A purchased package requires a distinct signed, entitlement-checked update feed before public-update functionality can be restored.

Geschützte Desktop-Kandidaten fragen keine öffentlichen GitHub-Updates ab und installieren sie nicht. Für Kaufpakete ist ein eigener signierter, lizenzgeprüfter Updatekanal erforderlich.

Der gesonderte lokale macOS-Signierentwurf (`electron-builder.private-mac.js`) gehört nicht in einen öffentlichen Release-Workflow. Er erfordert den exakten sauberen Quellcommit, einen privaten 0700-Ausgabeordner, echte vorhandene Developer-ID- und Notarisierungsdaten sowie die exakten CLI-Argumente `--config electron-builder.private-mac.js --mac --universal --publish never`. Freigabe und sichere Kundenauslieferung sind separate Schritte. Bis zur tatsächlichen Signatur-/Installerprüfung ist der Kandidat nicht verkaufsfertig.

The dedicated branch `dot/private-paid-cable-signing-20261224` is a private **candidate** lane only. No ordinary public packaging or update route is enabled. Version `9.20.2-private.1` cannot be sold or added to the production registry. The exact CI exception requires the owner-controlled workflow/environment commit pin and is not a general CI release mode.
