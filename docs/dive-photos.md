# iPhone Photos links

Build a new iOS dev client after prebuild so Expo registers DivePhotosModule and installs the Photos usage description. Opening a dive checks authorization without prompting. Choose from Photos or Find by time requests PhotoKit access. With limited access, use Manage limited Photos access to make additional assets available before selecting them. The system picker alone cannot grant durable access to arbitrary items.

Review the selection and tap unwanted thumbnails before saving. Use the sliders beside Find by time to adjust the camera clock. Camera correction is added to capture time, so enter -60 for a camera one minute fast. Matching includes creation times from dive start through dive end. The app translates SSRF wall time using the first computer's recorded zone or the phone's zone on that date. Check the preview after travel or daylight-saving changes. Manual selections without timestamps start at zero. If the logbook changes during selection or review, choose the items again so that timing and replacement links reflect the latest dive. The ellipsis menu on a thumbnail offers timing, replacement and unlink actions. Edit timing accepts signed seconds, and choosing a replacement retains that offset.

## Match an entire logbook

In Dives, tap + and choose Match photos to all dives. Adjust the camera correction if needed, then tap Find by time. The scan covers all logged dives regardless of the list filter. It skips planned, invalid and zero-duration dives and ignores assets already linked by Photos identifier. A video's start time determines its match. Limited access restricts the scan to authorized items.

Each unambiguous match starts selected. Tap the dive beside a thumbnail to deselect it. Where times overlap, choose one of the proposed dives or leave the item unlinked. Cancel discards the review. Save adds all checked links and refreshes the counts. If the logbook changed during review, scan again.

The linkDiveMedia core operation validates the full selection before changing any picture tables and creates one undo step. Older development builds that support Photos but lack this operation save one dive at a time. On those builds, undo applies per dive and a failed save can leave some completed links. Running the scan again skips existing links.

## Persistence and privacy

The existing updateDive patch accepts media with an optional remove filename and an add array of { filename, offsetSec } entries. Removing and adding in one operation replaces a link or changes its timing. Undo, redo and save use the existing logbook path. Merging rebases offsets and keeps the first occurrence of each filename.

Example saved by the core

```xml
<picture filename='ssrf-photos://v1/local/id%2FL0%2F001' offset='-1:05 min'/>
```

The other form is `ssrf-photos://v1/cloud/<encoded PHCloudIdentifier.stringValue>`. Identifiers are percent-encoded UTF-8. Zero offsets omit the attribute. Only identifiers and timing travel with the XML, including when a user shares or syncs it. Treat identifiers as private. No app media archive, upload or separate association database is involved. Thumbnails request local data only. Explicit viewing permits PhotoKit to fetch an image or player item from iCloud. Photos controls system caching.

The in-memory cloud-to-local cache can be lost without losing associations. Mapping can fail or be ambiguous even with a cloud ID. Local fallback links depend on the originating library. Missing items remain linked until explicitly unlinked or replaced. Android and desktop can retain picture records without resolving PhotoKit identifiers. Video duration comes from PhotoKit, so unavailable videos have no range.

## Automatic promotion

On logbook open and each return to the foreground, iOS checks local-only links in batches of up to 200 distinct identifiers. It uses existing Photos permissions and requests metadata only. A cloud identifier can be available before upload finishes. Promotion confirms that PhotoKit returned an identifier, not that another device has received the asset.

The app replaces eligible filenames in one undoable change and schedules the usual XML save. Current offsets and GPS are retained. Backgrounding or replacing the logbook cancels pending results. A pending redo defers promotion until a later retry. If the cloud link is already present on a dive, both records stay untouched to preserve their separate timings.

Unresolved items remain local. If an upload finishes while the app stays open, the next foreground transition retries the mapping. A device with access to the original local asset must save the promoted XML before another device can use the updated link.

## Verification

The native host suite exercises the pinned Subsurface parser and writer, including desktop paths with GPS, future URI versions, punctuation, non-ASCII identifiers, signed timing, merge, edit, invalid patches and undo/redo. This checks format compatibility with the shared core. A desktop GUI open/save cycle and Android runtime were not tested.

Both Swift files typechecked together against the simulator SDK and ExpoModulesCore. The PhotoKit service also typechecked against the iPhone SDK. No live library or signed device build was exercised. On a device, test limited selection, denied access and Settings recovery, offline thumbnails, explicit iCloud playback, a deleted asset and relinking. Reload the exported XML on a second device using the same iCloud Photos library to check cold cloud resolution. For a local-only link, return to the foreground after sync and verify the saved filename changes from local to cloud without changing the offset. Confirm unlink and undo leave the Photos library unchanged.
