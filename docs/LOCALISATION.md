# Localisation

The player view (`play.html`) can be shown in any language that has a
dictionary. The test bench (the editor) stays in English.

## How it works

* **One dictionary per language:** `static/js/locales/<code>.js`. Messages are
  keyed by their English text, gettext style. English needs no dictionary,
  and any message a dictionary lacks shows in English.
* **Code:** every piece of text a player reads goes through `static/js/i18n.js`:
  * `t('Your turn')`
  * `t('{name} took {card}', { name, card })` for values
  * `tn(n, '{n} card', '{n} cards')` for counts. Each language picks its own
    plural forms with `Intl.PluralRules`: Welsh has zero, one, two, few, many
    and other.
  * `tx('short name', 'Day sets')` gives the same English a different
    meaning (a context).
  * `N_('…')` marks text in a list that is built before the language is
    known; `t()` translates it where it is used.
  * In the tour, `M('… *bold* …')` keeps a whole sentence as one message,
    with bold parts marked inside it.
  Never build a sentence from English pieces: word order changes between
  languages.
* **Moves:** the engine logs each move as a template plus its values
  (`logMsg` in `engine.js`). Each player's screen renders the template in
  their own language, so players in one online room can use different
  languages. A `you\u0004…` entry in a dictionary is the version of a move
  told to the player who made it ("Cymeroch chi…" rather than
  "Cymerodd Ann…").
* **The game's own words** are translated as the game loads
  (`localizeProject`): card names and rules, sets, spirits, zones, written
  rules and options. They are looked up by their English text, so if a card's
  text changes in the project, its old translation no longer matches. The
  checker then lists the new text as missing, and the card shows in English
  until the dictionary is updated.
* **Grammar a key/value table can't hold** lives in the dictionary as code:
  * `ordinal(n)` ("1af", "2il")
  * `list(items, type)` (Welsh "a"/"ac" with the aspirate mutation: "a Chiwpid")
* **The language** comes from, in order:
  1. `#lang=cy` in the address
  2. the player's choice (the 🌐 picker on the setup screen and in the menu, kept on the device)
  3. the browser's languages
  4. otherwise English

## Card art in another language

Card pictures with words on them can be swapped per language. Add the
translated images next to the English ones, for example
`img/weirdwolves/seer.cy.webp`. Then map them in the dictionary's `art`:

```js
const art = {
  'img/weirdwolves/seer.webp': 'img/weirdwolves/seer.cy.webp',
  'img/weirdwolves/thumbs/seer.webp': 'img/weirdwolves/thumbs/seer.cy.webp',
};
```

Every path a card uses can be mapped: its image, its thumb and its small
thumb. Spirit cards work the same way.

## Adding a language

1. Copy `static/js/locales/cy.js` to `static/js/locales/<code>.js` and
   translate the values. Keep every `{value}` as it is, and give plural forms
   where the language needs them.
2. Import it in `static/js/i18n.js` (`CATALOGS`) and add it to `LANGUAGES`.
3. Add it to the service worker's list (`static/sw.js`) and the preloads in
   `play.html`. The offline tests check both.
4. Run `node tools/i18n_check.mjs <code>` to list missing messages and any
   with wrong `{values}`. `tests/js/i18n.test.js` runs the same check for
   every language.

## Checking layouts

`#lang=en-XA` turns on a test language: every message is about 40% longer,
accented and marked ⟦like this⟧. That shows text that would be clipped or
would push the layout out, with no real translation needed. With `#debug=1`
the console also lists messages that have no translation.

## Status

Welsh (`cy`) is a complete first draft, still to be checked by a
first-language speaker. Points to look at:

* The card and spirit names follow the Welsh card art (Dewin, Ceidwad,
  Gwarchod, Dirnad, Bleidd-ddyn, Pibydd, Swyn, Lleidr, Lladrad, Siryf,
  Dylanwad, Ysbryd Datgelu, Ysbryd
  Serch, Ysbryd y Darian), and the spirits' rules are the words on their
  cards. Every card and spirit has Welsh art (`*.cy.webp`); the thumbnails
  have no words, so they are shared.
* Card names put into sentences as values are not mutated (for example
  "Cymerodd Ann Ceidwad" rather than "Geidwad").
* "neu" in lists does not mutate the next word.
* Numbers are written as figures in Welsh text.
* The game's title is translated as "Bleiddiaid: Ysbrydion".
