# 06 — Settings, admin and Cloud Backup

Device-level settings, reached through the **Settings** cog on the home screen.
These are not one of the five game categories (Create, Join, Manage, Export,
Display), but they feed them: the club details and BridgeWebs and EBU credentials
set here appear in exports ([04 — Export Game](04-export-game.md)) and on the
create form ([01 — Create Game](01-create-game.md) `CREATE-BW-1`).

Protected screens ask for the **admin key** once per device. This is separate from
the director token: it gates the box's device settings, not game management.

**No script is needed for this file.** Settings are not tied to a game.

**Device:** any device on the box's network. You need the **admin key** (printed
on the device label, or output by the box's first-boot migration).

---

## 1. Admin unlock

| Check   | Step                                                                                                                     | Expected                                                  | Actual | Comments |
| ------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ------ | -------- |
| ☐ SET-1 | Tap the **Settings** cog (top-right of the home screen).                                                                 | The **Settings** menu, or an **"Admin Access"** prompt.   |        |          |
| ☐ SET-2 | If prompted, enter the **admin key** and tap **Unlock**.                                                                 | Settings menu appears.                                    |        |          |
| ☐ SET-3 | Confirm the menu lists: **WiFi Settings**, **BridgeWebs**, **EBU**, **Cloud Backup**, **Update Admin Key**, **Log Out**. | All present, and **no** separate "Club Information" item. |        |          |
| ☐ SET-4 | Enter a **wrong** admin key on a fresh unlock attempt.                                                                   | Rejected; settings stay locked.                           |        |          |

---

## 2. WiFi

| Check   | Step                                                            | Expected                                                                                                                                                  | Actual | Comments |
| ------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SET-5 | **WiFi Settings** (header "Wifi Settings").                     | Network dropdown, a **Rescan** link, a password field, **Test Connection**, **Save & Apply**.                                                             |        |          |
| ☐ SET-6 | Tap **Rescan**.                                                 | The list repopulates with nearby networks.                                                                                                                |        |          |
| ☐ SET-7 | Pick a network, type its **password**, tap **Test Connection**. | Tests the credentials; **Save & Apply** stays disabled until a test **succeeds**.                                                                         |        |          |
| ☐ SET-8 | On a **successful** test, tap **Save & Apply**.                 | The box connects out to that network. _(This drops the client hotspot briefly — expected on real hardware; reconnect your device to the box afterwards.)_ |        |          |

---

## 3. Club details & EBU

| Check    | Step                                                                   | Expected                                                                                                                                                                                                                                    | Actual | Comments |
| -------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SET-9  | **EBU**.                                                               | "Club Name", "EBU Club Number" and "EBU Password" fields. With no password saved, the password hint reads that it is only needed to submit results to the EBU.                                                                              |        |          |
| ☐ SET-10 | Enter a club name and number, leave the password **empty** → **Save**. | **✅ EBU settings saved**; the club details appear in exported USEBIO files (verify in [04 — Export Game](04-export-game.md) `EXP-6`). Leaving out the name or number shows **Club name is required** / **EBU number is required** instead. |        |          |

---

## 4. BridgeWebs

| Check    | Step                                       | Expected                                                                                                                                                             | Actual | Comments |
| -------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SET-11 | **BridgeWebs**.                            | Fields for the club's BridgeWebs credentials / club id.                                                                                                              |        |          |
| ☐ SET-12 | Enter (or confirm) credentials → **Save**. | Saved. When set, a **Use BridgeWebs Event** picker appears on the create form (`CREATE-BW-1`) and **Upload to BridgeWebs** appears on a finalised game (`EXP-BW-1`). |        |          |

---

## 5. Cloud Backup

A subscription feature. Behaviour depends on whether the box is **cloud-enabled**
and entitled — **both** states below are valid test outcomes.

### If cloud backup is NOT enabled on this box

| Check     | Step                                      | Expected                                                                                                           | Actual | Comments |
| --------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ CLOUD-1 | **Cloud Backup** (header "Cloud Backup"). | Copy reads it's not enabled, e.g. **"Cloud backup is not enabled on this box…"**, and **no "Back up now" button**. |        |          |

### If cloud backup IS enabled

| Check     | Step                                                                                                             | Expected                                                                                                                       | Actual | Comments |
| --------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ CLOUD-2 | **Cloud Backup**.                                                                                                | A **"Games backed up"** panel showing a relative time (e.g. "3 minutes ago") or **"Not yet"**, and a **Back up now** button.   |        |          |
| ☐ CLOUD-3 | Tap **Back up now**.                                                                                             | Button briefly reads **"Backing up..."** and disables; a green **"✅ Backup started"** message appears.                        |        |          |
| ☐ CLOUD-4 | Wait a few seconds.                                                                                              | The **"Games backed up"** time updates to a recent time (the box completes the sync in the background).                        |        |          |
| ☐ CLOUD-5 | Tap **Back up now** rapidly several times.                                                                       | Stays disabled for a few seconds after a press (debounced); does not error.                                                    |        |          |
| ☐ CLOUD-6 | **Fire-and-forget:** confirm pressing **Back up now** never restarts the app or interrupts a running game/timer. | Nothing else changes; the game keeps running.                                                                                  |        |          |
| ☐ CLOUD-7 | **(If reproducible)** With the box's internet unplugged, trigger a backup and wait.                              | A soft warning (e.g. "Last backup didn't complete (the box was offline). It will retry automatically."), **not** a hard error. |        |          |

---

## 6. Admin key & logout

| Check    | Step                                                                                             | Expected                                                                                 | Actual | Comments |
| -------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SET-13 | **Update Admin Key**: enter **New Admin Key** + matching **Confirm Admin Key** → **Update Key**. | Saved. _(Remember the new key!)_                                                         |        |          |
| ☐ SET-14 | Return to the Settings menu → **Log Out**.                                                       | Settings re-lock and you are returned to the **home screen** (not the admin key prompt). |        |          |
| ☐ SET-15 | Open a protected setting again.                                                                  | The admin key prompt returns (proving logout). Enter the **new** key → accepted.         |        |          |
