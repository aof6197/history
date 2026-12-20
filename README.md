# Frisbie Family History

An interactive family tree built with [D3.js](https://d3js.org). It reads an export
of the Frisbie Family Tree on Ancestry.com and adds historical context for each
generation, drawn from archives, libraries, museums, newspapers and government sources.

Ancestry stays the **master copy** that relatives can edit. This site is a published
snapshot of it: when the tree changes, re-export it and refresh the site.

## What visitors can do

- **Tree view.** The tree is centered on one person, with ancestors to the left and
  descendants to the right. Click anyone to re-center on them. Drag to move, scroll to zoom.
- **Timeline view.** Every lifetime is drawn as a bar, laid over shaded bands for the
  events of each era: the founding of Branford, King Philip's War, the Revolution, the
  Civil War, the founding of Red Cloud, the Dust Bowl and more.
- **Person panel**, with four tabs:
  - *Life*: vital records, family links, every record from the tree, and a
    generation-by-generation path back through their ancestors.
  - *Their times*: how this person's life fits the history around them. It separates
    what records say about the person from what was happening around them, and every
    item links to its source.
  - *Stories*: photos, documents and written stories you add.
  - *Sources*: the genealogical records from Ancestry plus the historical sources.
- **Archive view**: every photo, document and family story in one place, filterable,
  with links back to the person each item is about.
- **Search** by name. Links can point to a specific person: `…/#p=I282545129001`.

**Privacy:** anyone who may be living (no death record and born within the last
100 years, or no dates at all) appears only as "Living [Surname]", with no dates,
places, notes, sources or photos. This happens automatically in the converter.
If someone has died but Ancestry has no death date for them yet, add their ID to
`knownDeceased` in `data/site.json`. Facts from outside sources that aren't on
Ancestry yet (for example, Barbara's dates from her obituary) go under `corrections`,
each with its source. Entering them on Ancestry is the lasting fix.

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/app.js` | The site |
| `data/family.json` | Generated from your Ancestry export. Don't edit it by hand |
| `data/context.json` | Historical research per person, plus shared topics and timeline eras. Safe to edit |
| `data/media.json` | Your list of photos and stories, keyed by person ID. Safe to edit |
| `data/site.json` | Site title, the person shown first, and a link to the Ancestry tree |
| `media/` | Your photo and document files |
| `scripts/gedcom_to_json.py` | Converts the Ancestry export into `data/family.json` |

The `.ged` export itself is **never** committed (see `.gitignore`), because it holds
full details on living relatives.

## Updating the site after you change the tree on Ancestry

1. **Export from Ancestry:** open the tree, then *Tree name ▾ → Tree Settings → Export tree →
   Export*. Once the file is generated, click *Download your GEDCOM file*. Only the tree
   owner can do this.
2. Unzip it if needed, then run this from the repository folder (Python 3, no extra packages):
   ```bash
   python3 scripts/gedcom_to_json.py "path/to/Frisbie Family Tree.ged" data/family.json \
       --context data/context.json --media data/media.json --site data/site.json
   ```
3. Commit and push `data/family.json`. GitHub Pages updates within a minute or two.

Person IDs stay the same across exports from the same Ancestry tree, so the research
and photos remain attached to the right people.

## Adding photos and stories

The Ancestry export lists photo and story titles but doesn't include the files.
To add them:

1. On Ancestry, open the person's **Gallery**, and download each photo or document.
2. Put the files in `media/`. One folder per person works well, for example `media/howard/`.
3. List them in `data/media.json` under the person's ID. The ID is shown at the bottom
   of each person's panel on the site.
   ```json
   "I282545123542": [
     {"type": "photo", "title": "Howard I Frisbie", "file": "media/howard/portrait.jpg", "caption": "About 1930"},
     {"type": "document", "title": "Story by James Frisbie", "file": "media/howard/ss-dewey-3.pdf"},
     {"type": "story", "title": "What Grandma remembered", "text": "Type the story right here…"},
     {"type": "audio", "title": "Call with Jim", "file": "media/audio/call.m4a", "date": "2025"}
   ]
   ```
4. Items that aren't about one person go in the `_archive` list in `data/media.json`
   (add `"person": "<ID>"` to link one). They appear in the Archive view.
5. Re-run the converter (step 2 above) and push.

**Before publishing family papers,** remove email addresses and the names, birth dates or
addresses of living relatives. The site is public. Family accounts that disagree with
records are kept, and the person's "Their times" tab notes the difference.

Keep images under about 1 MB each (2000 px on the long side is plenty). Shrink audio before
adding it, since GitHub rejects files over 100 MB. Spoken-word quality is plenty:
`ffmpeg -i in.m4a -ac 1 -ar 22050 -c:a aac -b:a 48k -movflags +faststart out.m4a`.
File each recording under the person speaking, and give it a `"speakers"` line naming
everyone heard on it. If the speaker isn't in the tree, or is a living relative not listed under `showLiving` in
`data/site.json`, file it under the person it's mainly about. To list it under another person too, add a copy of the entry
under that person with `"alsoAbout": "<speaker's page ID>"`. It then appears once in the Archive.

## Adding or correcting historical context

Edit `data/context.json`:

- `people.<ID>.summary`: a few sentences on how this life fits its times.
- `people.<ID>.documented`: facts about this person specifically. Each one needs a source.
- `people.<ID>.topics`: keys from the shared `topics` list, which hold the wider history.
- `eras`: the shaded bands on the timeline.

Then re-run the converter. Good places to look for more:
[Chronicling America](https://chroniclingamerica.loc.gov/) and
[Nebraska Newspapers](https://nebnewspapers.unl.edu/) for newspapers,
[History Nebraska](https://history.nebraska.gov/),
[ConnecticutHistory.org](https://connecticuthistory.org/), the
[Connecticut State Library](https://ctstatelibrary.org/) (its Frisbie-Frisbee Family Association collection, RG 074),
the [Kentucky Historical Society](https://history.ky.gov/), and the
[National Archives](https://www.archives.gov/research/genealogy).

### Research leads already found

- **Isaac Ichabod Frisbie's Civil War letters, 1862 journal and 1865 diary** are at
  Emory University's Rose Library ([catalog record](https://search.libraries.emory.edu/catalog/990027679570302486)).
  Scans or transcriptions would make a great Stories entry.
- His **1918 obituary** is on page 1 of the
  [Red Cloud Chief, 29 Aug. 1918](https://nebnewspapers.unl.edu/lccn/sn84022835/1918-08-29/ed-1/seq-1/).
- **Captain Samuel Frisbie's death at Martinique (1760):** the reason he was there
  isn't documented yet. Try the Connecticut Historical Society's French and Indian War papers.
- **Edward Frisbie's birthplace** is entered on Ancestry as "Branford, 1620", but
  Branford wasn't founded until 1644. It's worth correcting on Ancestry.

## Turning on GitHub Pages (one time)

The repository must be public, or you need a paid GitHub plan.

1. On GitHub, open the repository's **Settings → Pages**.
2. Under *Build and deployment*, set **Source** to *Deploy from a branch*, then choose
   **Branch: `main`** and **folder: `/ (root)`**. Click **Save**.
3. After a minute, the site is live at **https://aof6197.github.io/history/**.

To preview locally, run `python3 -m http.server` in this folder and open
http://localhost:8000. Opening `index.html` directly won't load the data.

## Customizing

- `data/site.json`: `title`, `homePerson` (the ID shown first) and `ancestryUrl`.
  If you make the Ancestry tree viewable by relatives, paste its link here and it will
  appear in the footer.
- Colors and fonts are at the top of `css/style.css`. Dark mode follows the visitor's
  system setting.
