# Undo History Browser

**English** · [Français](#français) · [github.com/denisb3142/undo-history-browser](https://github.com/denisb3142/undo-history-browser)

A LUNA Add On that shows the session's undo history, in the style of Logic Pro's Undo
History. Every undoable action is listed, newest at the top. Click a line to undo or redo
up to that point, in one step.

Requires LUNA 3.1.3 or later (on LUNA 3.1.2, use version 1.0.0). Opens in the browser panel
beside the Timeline, or in its own floating window that you can resize.

![Undo History Browser](screenshot.png)

## What's new in 1.1.0

- **LUNA's official undo history.** The Add On now uses the history the LUNA Builder SDK 3.1.3
  provides (`session.undoHistory` and `session.undoTo`). It no longer reads any undocumented
  part of LUNA, so a LUNA update is far less likely to break it.
- **Jump to any entry in one step.** A click undoes or redoes to that line with a single
  command, however far it is.
- **New icon.**
- **Trash Unused Audio.** In LUNA 3.1.3, `File > Trash Unused Audio...` asks whether to clear
  the undo queue first: `No` keeps the history, `Yes` clears it. The README and the panel's
  tooltip say so.
- **Requires LUNA 3.1.3 or later** (on LUNA 3.1.2, use version 1.0.0).

## Features

- **The whole history.** The list is LUNA's own history, including actions made before the
  panel was opened. It also includes actions made by other Add Ons, under the name each
  gives its action.
- **Newest first.** The current state is at the top, numbered 1; 2 is the action before it,
  and so on down to the oldest action LUNA keeps. The last line, `Start of history` (or
  `Oldest kept state`), undoes everything LUNA still keeps. Actions that can be redone sit
  above the current state, greyed and marked `REDO`.
- **Click to go back or forward.** Click a line below the current state to undo back to it.
  Click a `REDO` line to redo up to it. LUNA moves there in a single undo or redo call.
- **Follows LUNA.** The list updates as you work, undo or redo in LUNA (Cmd+Z, Shift+Cmd+Z)
  or in another Add On. A new action appears at the top as 1, and the list scrolls back to
  the top to show it. A new action also removes the `REDO` lines, as in LUNA.
- **Saved with the session.** LUNA stores the history in the session. It is still there
  after closing and reopening the session, and after restarting LUNA.
- **Panel or window.** It opens in the browser panel beside the Timeline. Use the switch in
  its header to move it to a floating window you can resize, and back. LUNA remembers the
  choice, even after a restart.
- **Shows its scope.** The header counts the actions LUNA keeps (for example `14/64`, 64 being
  LUNA's own limit), and
  says when older ones have been dropped.

## How the history works

**The 64-action limit is not a limit of this Add On: it is how LUNA itself manages undo.**
LUNA deletes older actions on its own, and the Add On shows everything LUNA still keeps.

LUNA keeps a rolling history of your last 64 actions. Think of it as a window that slides
forward as you work: when you make your 65th action, the oldest one is permanently dropped
to make room, and so on. You can never go back further than the oldest action still in the
window. The bottom line shows that point. Once LUNA has started dropping actions, it reads
`Oldest kept state`, and it is usually not the start of your session; before that, it reads
`Start of history`.

- Number 1 is always where you are now. Each number counts the steps back from there:
  clicking line 2 undoes one action, line 3 undoes two, and so on.
- Redo entries (actions you have undone) appear above, in grey and marked `REDO`. If you make
  a new action while redo entries exist, they are discarded, as in any undo history.
- The history is saved with the session: it survives closing the session and restarting
  LUNA, and version saves keep it. Auto-backups do not.
- `File > Trash Unused Audio...` first asks whether to clear the undo queue: `Yes` clears the
  whole history, `No` keeps it.
- Some actions are not undoable in LUNA itself, such as solo, input monitoring, record arm
  and a track's automation mode, so they never appear in the history. Neither do transport
  and view changes: play, stop and the playhead position, loop on/off and loop range, click,
  count-in, pre-roll, varispeed, selection, zoom, scrolling and grid settings. Mute, solo
  safe, volume, pan, trim, polarity, plugins, clips, markers, tempo and track name, color and
  comments are undoable and do appear.
- Changes made by other Add Ons appear in the history too, under the name the Add On gives
  them or LUNA's own.
- The names come from LUNA. Some are generic (`Clear`, `Set Value`), and LUNA gives no more
  detail about them.
- These limits come from LUNA itself, not from this Add On.

Measured on LUNA 3.1.3 (macOS). That the history survives a LUNA restart was measured on
LUNA 3.1.2.

## Installation

**From the LUNA Showcase**: open LUNA's Add Ons showcase, find Undo History Browser and click
Install.

**From GitHub**: in LUNA's Add Ons showcase, import
`https://github.com/denisb3142/undo-history-browser`: LUNA installs the `.lunaaddon` file of
the latest release. You can also download that file from the
[releases](https://github.com/denisb3142/undo-history-browser/releases) page and open it with
LUNA.

Then open it from LUNA's **Add Ons** menu, under **Browsers**. Once you have moved it to a
window, it is listed under **Windows**.

## Development

The Add On is plain HTML and JavaScript with no build step. It is made of `manifest.json`,
`index.html`, `logic.js` (follows the history and moves to an entry, no DOM) and `main.js`
(the page). It uses the LUNA Builder SDK 3.1.3 through its bundled script,
`vendor/luna.global.js`: the history is the SDK's `session.undoHistory`, and a click calls
`session.undoTo(uid)`.

```sh
npm install
npm test        # runs against the SDK's simulated engine; LUNA is not needed
```

The tests use the undo history of the SDK's `Luna.MockEngine`, which behaves as LUNA's does.
`tests/screenshot-fixture.js` builds the demo session of the screenshot.

To try changes in LUNA, link or copy this folder into LUNA's Add Ons folder:
`/Library/Application Support/Universal Audio/LUNA/Add Ons` on macOS. With the LUNA Builder
SDK, run `ua-builder install`.

## License

MIT, see [LICENSE](LICENSE). `vendor/luna.global.js` is the LUNA Builder SDK by Universal
Audio, Inc., under the Apache License 2.0 (see `vendor/`).

Logic Pro is a trademark of Apple Inc. LUNA is a trademark of Universal Audio, Inc. This
project is not affiliated with either company.

---

## Français

[English](#undo-history-browser) · [github.com/denisb3142/undo-history-browser](https://github.com/denisb3142/undo-history-browser)

Un Add On LUNA qui affiche l'historique d'annulation de la session, à la manière de
l'historique d'annulation de Logic Pro. Toutes les actions annulables sont listées, la plus
récente en haut. Un clic sur une ligne annule ou rétablit jusqu'à ce point, en une seule fois.

Nécessite LUNA 3.1.3 ou plus récent (sur LUNA 3.1.2, utilisez la version 1.0.0). S'ouvre
dans le panneau Browser, à côté du Timeline, ou dans sa propre fenêtre flottante,
redimensionnable.

## Nouveautés de la 1.1.0

- **L'historique officiel de LUNA.** L'Add On utilise maintenant l'historique fourni par le
  LUNA Builder SDK 3.1.3 (`session.undoHistory` et `session.undoTo`). Il ne lit plus aucune
  partie non documentée de LUNA : une mise à jour de LUNA risque donc beaucoup moins de le
  casser.
- **Aller à n'importe quelle entrée en une seule étape.** Un clic annule ou rétablit jusqu'à
  cette ligne en une seule commande, aussi loin soit-elle.
- **Nouvelle icône.**
- **Trash Unused Audio.** Dans LUNA 3.1.3, `File > Trash Unused Audio...` demande d'abord s'il
  faut vider la file d'annulation : `No` garde l'historique, `Yes` l'efface. Le README et
  l'info-bulle du panneau le disent.
- **Nécessite LUNA 3.1.3 ou plus récent** (sur LUNA 3.1.2, utilisez la version 1.0.0).

## Fonctions

- **Tout l'historique.** La liste est l'historique de LUNA lui-même, y compris les actions
  faites avant l'ouverture du panneau. On y trouve aussi les actions faites par d'autres
  Add Ons, sous le nom que chacun donne à son action.
- **Le plus récent d'abord.** L'état actuel est en haut, numéroté 1 ; 2 est l'action d'avant,
  et ainsi de suite jusqu'à la plus ancienne action que LUNA garde. La dernière ligne,
  `Start of history` (ou `Oldest kept state`), annule tout ce que LUNA garde encore. Les
  actions qu'on peut rétablir sont au-dessus de l'état actuel, grisées et marquées `REDO`.
- **Un clic pour revenir en arrière ou avancer.** Cliquez sur une ligne sous l'état actuel
  pour annuler jusqu'à elle. Cliquez sur une ligne `REDO` pour rétablir jusqu'à elle. LUNA y
  va en un seul appel d'annulation ou de rétablissement.
- **Suit LUNA.** La liste se met à jour quand vous travaillez, annulez ou rétablissez dans
  LUNA (Cmd+Z, Maj+Cmd+Z) ou dans un autre Add On. Une nouvelle action apparaît en haut avec
  le numéro 1, et la liste remonte en haut pour la montrer. Une nouvelle action efface aussi
  les lignes `REDO`, comme dans LUNA.
- **Enregistré avec la session.** LUNA garde l'historique dans la session. Il est toujours là
  après avoir fermé et rouvert la session, et après un redémarrage de LUNA.
- **Panneau ou fenêtre.** Il s'ouvre dans le panneau Browser, à côté du Timeline. Le
  sélecteur de son en-tête le déplace dans une fenêtre flottante redimensionnable, et
  inversement. LUNA mémorise ce choix, même après un redémarrage.
- **Indique sa portée.** L'en-tête compte les actions que LUNA garde (par exemple `14/64`, 64
  étant la limite propre à LUNA) et
  signale quand les plus anciennes ont été supprimées.

## Comment fonctionne l'historique

**La limite de 64 actions n'est pas une limite de cet Add On : c'est la façon dont LUNA
lui-même gère l'annulation.** LUNA supprime les anciennes actions de lui-même, et l'Add On
affiche tout ce que LUNA garde encore.

LUNA garde un historique glissant de vos 64 dernières actions. Imaginez une fenêtre qui avance
à mesure que vous travaillez : à votre 65e action, la plus ancienne est définitivement
supprimée pour faire de la place, et ainsi de suite. Vous ne pouvez jamais revenir plus loin
que la plus ancienne action encore dans la fenêtre. La dernière ligne montre ce point. Une
fois que LUNA a commencé à supprimer des actions, elle s'appelle `Oldest kept state`, et ce
n'est en général pas le début de votre session ; avant cela, elle s'appelle
`Start of history`.

- Le numéro 1 est toujours l'endroit où vous êtes. Chaque numéro compte les pas en arrière
  depuis là : cliquer sur la ligne 2 annule une action, la ligne 3 en annule deux, etc.
- Les entrées à rétablir (les actions que vous avez annulées) apparaissent au-dessus, en gris
  et marquées `REDO`. Si vous faites une nouvelle action alors qu'il en existe, elles sont
  supprimées, comme dans tout historique d'annulation.
- L'historique est enregistré avec la session : il survit à la fermeture de la session et au
  redémarrage de LUNA, et les sauvegardes de version le gardent. Les auto-backups, non.
- `File > Trash Unused Audio...` demande d'abord s'il faut vider la file d'annulation :
  `Yes` efface tout l'historique, `No` le garde.
- Certaines actions ne sont pas annulables dans LUNA lui-même, comme le solo, l'écoute de
  l'entrée (input monitoring), l'armement d'enregistrement (record arm) et le mode
  d'automation d'une piste : elles n'apparaissent donc jamais dans l'historique. Les
  changements de transport et d'affichage non plus : lecture, arrêt et position de la tête de
  lecture, activation et bornes de la boucle, clic, décompte, pre-roll, varispeed, sélection,
  zoom, défilement et réglages de grille. Le mute, le solo safe, le volume, le panoramique, le
  trim, la polarité, les plugins, les clips, les marqueurs, le tempo et le nom, la couleur et
  les commentaires des pistes sont annulables et apparaissent bien.
- Les modifications faites par d'autres Add Ons apparaissent aussi dans l'historique, sous le
  nom que leur donne l'Add On ou sous celui de LUNA.
- Les noms viennent de LUNA. Certains sont génériques (`Clear`, `Set Value`), et LUNA n'en dit
  pas plus.
- Ces limites viennent de LUNA lui-même, pas de cet Add On.

Mesuré sur LUNA 3.1.3 (macOS). La conservation de l'historique après un redémarrage de LUNA
a été mesurée sur LUNA 3.1.2.

## Installation

**Depuis le Showcase de LUNA** : ouvrez le Showcase des Add Ons dans LUNA, trouvez Undo
History Browser et cliquez sur Install.

**Depuis GitHub** : dans le Showcase des Add Ons de LUNA, importez
`https://github.com/denisb3142/undo-history-browser` : LUNA installe le fichier `.lunaaddon`
de la dernière release. Vous pouvez aussi télécharger ce fichier depuis la page des
[releases](https://github.com/denisb3142/undo-history-browser/releases) et l'ouvrir avec
LUNA.

Ouvrez-le ensuite depuis le menu **Add Ons** de LUNA, rubrique **Browsers**. Une fois déplacé
dans une fenêtre, il figure dans la rubrique **Windows**.

## Développement

L'Add On est en HTML et JavaScript simples, sans étape de compilation. Il se compose de
`manifest.json`, `index.html`, `logic.js` (suit l'historique et va à une entrée, sans DOM) et
`main.js` (la page). Il utilise le LUNA Builder SDK 3.1.3 par son script empaqueté,
`vendor/luna.global.js` : l'historique est `session.undoHistory` du SDK, et un clic appelle
`session.undoTo(uid)`.

```sh
npm install
npm test        # s'exécute sur le moteur simulé du SDK ; LUNA n'est pas nécessaire
```

Les tests utilisent l'historique d'annulation du `Luna.MockEngine` du SDK, qui se comporte
comme celui de LUNA. `tests/screenshot-fixture.js` construit la session de démonstration de
la capture d'écran.

Pour essayer des changements dans LUNA, liez ou copiez ce dossier dans le dossier Add Ons de
LUNA : `/Library/Application Support/Universal Audio/LUNA/Add Ons` sur macOS. Avec le LUNA
Builder SDK, lancez `ua-builder install`.

## Licence

MIT, voir [LICENSE](LICENSE). `vendor/luna.global.js` est le LUNA Builder SDK d'Universal
Audio, Inc., sous licence Apache 2.0 (voir `vendor/`).

Logic Pro est une marque d'Apple Inc. LUNA est une marque d'Universal Audio, Inc. Ce projet
n'est affilié à aucune de ces deux sociétés.
