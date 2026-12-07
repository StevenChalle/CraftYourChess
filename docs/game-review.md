# Revue d'une partie (page d'étude)

Une page pour étudier une partie en détail sans quitter l'app : l'échiquier en grand, Stockfish en direct, les variantes, la courbe d'évaluation. Décision résumée dans [decisions.md](decisions.md) (2026-11-05).

## Où, et comment on y arrive

- `/player/review?lichess=…&chesscom=…&review=<gameRef>&ply=<demi-coup>` (ou `?import=true&review=…` pour une partie importée). La page vit dans le profil, pour réutiliser sa session (entraînements, critères d'analyse), sous son en-tête mais **sans ses onglets** (`ProfileTabs` dans `routes/player/route.tsx`).
- Le paramètre s'appelle `review`, pas `game` : `game` lance déjà l'analyse rapide d'une partie (session).
- Points d'entrée (`ReviewLink`) : le bouton **Review** du panneau de la courbe d'évaluation (à la place du lien « Analyze on Lichess »), au coup survolé ; l'icône de chaque ligne des listes de parties (profil, imports, résultats), sur téléphone aussi, à côté de l'entraînement ; « Étudier cette position » d'un entraînement (à la place de « Analyser sur Lichess » : plus besoin de quitter l'app ; un lien, ctrl + clic l'ouvre dans un autre onglet ; l'entraînement reste ouvert, et le lien du haut devient « ← Retour à l'entraînement »).
- La partie se charge par `library.findOne` (plateforme pour un compte, lot en mémoire pour un import). Une partie importée est perdue au rechargement de la page, comme le lot.

## Ce que montre la page

- **L'échiquier** (`StudyBoard`), le même composant et les mêmes réglages que l'entraînement, à la taille de l'entraînement (`useBoardSize` avec la largeur du panneau), une **barre d'évaluation** à côté (chances de gain, comme Lichess) et la flèche du meilleur coup du moteur. Tous les coups légaux se jouent, des deux camps ; les flèches dessinées au clic droit s'effacent au coup suivant.
- **Le panneau** (`StudyView`) : le moteur ; les coups ; les boutons de navigation ; en bas, la partie elle-même : les joueurs et le résultat, puis sous un trait l'ouverture (chacun sur une seule ligne, coupé par « … » plutôt que sur deux), et le bouton principal (rejouer les erreurs de la partie, ou l'analyser). Sur téléphone, l'ordre reste : échiquier, boutons, action, une ligne pour le moteur (l'évaluation à gauche quand il est allumé, son interrupteur à droite : `EngineHeader`), onglets ; la partie (joueurs, résultat, lien, ouverture) passe dans l'onglet Infos, pour laisser la place au reste.
- **Les coups** (`MoveList`) : ceux de la partie deux par deux, avec les erreurs du joueur (rouge), celles de l'adversaire (anneau) et le temps passé ; les variantes entre les coups de la partie, chacune sur sa ligne ; là où une variante se divise, chaque branche a sa ligne, en retrait sous elle (lisible même imbriquée). L'évaluation principale et celle de chaque ligne du moteur sont sur une pastille aux couleurs du camp qui mène : blanche quand les Blancs ont l'avantage (ou à égalité), noire quand ce sont les Noirs. À côté du résultat, un lien vers la partie sur sa plateforme (quand elle en a une).
- **Les pendules** (quand la partie les a) : de part et d'autre des boutons de navigation, le temps restant à chacun au coup affiché (`clocksAt`), sur un affichage neutre (pas les pastilles blanches ou noires, réservées aux évaluations) avec, sur son bord extérieur, une barrette à la couleur du camp ; celle du joueur du bas toujours à gauche, et elles suivent le retournement de l'échiquier. Dans une variante, celles du coup de la partie d'où elle part, estompées.
- **Les graphiques** sous l'échiquier, en deux onglets (Évaluation, ouvert à l'arrivée, et Temps, seulement quand la partie a ses pendules).
- **La courbe** (`EvalChart` avec `onSelect`) : le coup affiché marqué, un clic y va ; le coup survolé montre, au-dessus de la courbe, les mêmes informations que le panneau de la courbe du profil (coup, évaluation et écart, temps passé, pendule, erreur) à côté d'un échiquier de 240 px.
- **Le temps** (`TimeChart`, calculs dans `timeChart.ts`) : une barre par coup, en miroir : les coups des Blancs montent au-dessus de l'axe, ceux des Noirs descendent dessous, à leurs couleurs, celles de l'adversaire plus pâles. Hauteur en racine carrée du temps passé (une longue réflexion n'écrase pas les coups joués en quelques secondes). Une ligne fine par camp suit sa pendule (le zeitnot qui arrive). Les erreurs comme sur la courbe, si la partie est analysée : barres rouges pour le joueur, anneau pour l'adversaire. Mêmes gestes que la courbe : coup affiché marqué, clic pour y aller, aperçu au survol (coup, évaluation et écart si la partie est analysée, temps passé, pendule, échiquier). Pas besoin d'analyse.
- **Téléphone** : l'échiquier en haut de l'écran à l'arrivée, les boutons ◀ ▶ en grand, puis des onglets Éval (ouvert à l'arrivée) / Temps (quand la partie a ses pendules) / Moteur (ses lignes seulement : l'évaluation et l'interrupteur sont sur la ligne au-dessus) / Coups / Infos.

## Navigation et variantes

- L'arbre des coups (`features/study/tree.ts`, immuable) : un nœud par position, identifié par les coups UCI depuis le début. Les coups de la partie sont marqués `inGame`.
- `study.ts` (réducteur) : aller à un nœud, avancer / reculer / début / fin, jouer un coup ou une ligne du moteur, supprimer une variante. On retient la **ligne regardée** (la position la plus loin atteinte) : → la suit tant qu'on reste dans la variante ; revenu sur un coup de la partie (← ou clic), → reprend la partie.
- Clavier : ← → coup par coup, ↑ / Début et ↓ / Fin, espace joue le meilleur coup du moteur, F retourne l'échiquier. Molette sur l'échiquier : un cran, un coup (sans faire défiler la page).
- L'adresse suit le coup de la partie affiché (`ply`), sans remplir l'historique.
- Un coup refusé (échiquier désynchronisé) est ignoré, jamais une erreur ; l'échiquier est remis sur la position après chaque coup.
- Les variantes ne sont **pas enregistrées** : elles disparaissent en quittant la page.
- La promotion se fait en dame (comme dans l'entraînement).

## Le moteur en direct

- `LiveEngine` (`liveEngine.ts`) : un Stockfish, une position à la fois. Changer de position arrête la recherche en cours (`stop`), qui se termine avant la suivante (une position envoyée pendant une recherche plante le moteur WASM). Recherche `go depth` jusqu'à 22 (18 sur téléphone), 3 lignes (MultiPV), résultats à chaque itération complète (`Stockfish.analyse`).
- Le dernier résultat de chaque position est gardé en mémoire : y revenir l'affiche tout de suite, sans relancer une recherche déjà complète.
- Les coups enchaînés vite (touche maintenue) ne cherchent que là où l'on s'arrête (120 ms).
- C'est une **activité du joueur** (`lib/activity.ts`) pendant qu'il cherche : l'analyse de fond attend. Arrêté quand l'onglet du navigateur est caché.
- **Allumé à l'ouverture sur le début de la partie, éteint à l'ouverture sur une position précise** (`ply` > 0), rien n'est retenu : l'interrupteur on / off fait le reste. Éteint, plus aucune évaluation : ni le chiffre, ni la barre (qui garde sa place, l'échiquier ne bouge pas), pas même celle de l'analyse.
- Les lignes restent immobiles sous la souris, pour cliquer un coup sans qu'une recherche plus profonde le déplace. Un coup survolé montre la position où il mène sur un petit échiquier sous sa ligne, toujours à droite (il ne se déplace pas d'un coup à l'autre) (à la souris seulement : au doigt, le toucher joue le coup). Sur une ligne, la molette et les flèches (← →, ↑ / Début, ↓ / Fin) parcourent ses coups sur ce petit échiquier, sans toucher à celui de la partie : le coup montré s'allume dans la ligne, qui défile jusqu'à lui s'il était coupé (sans points de suspension, qui cacheraient la suite) ; une ligne qui défile sous une souris immobile ne change pas le coup montré ; un clic sur la ligne la joue jusqu'à ce coup. Les flèches ne reviennent à la partie qu'une fois la souris sortie des lignes.

## Analyse sur la page

- Partie déjà analysée : jugée depuis le cache (`useCachedReviews`) avec les critères de l'onglet Analyse.
- Sinon, un bouton **Analyser la partie** (pas d'analyse automatique à l'ouverture : elle prendrait le processeur pendant l'exploration). L'analyse passe par la file du joueur de la session (`playerAnalysis.ts`), comme celle lancée depuis une liste : ses deux étapes, puis l'approfondissement automatique de toutes les autres positions, la ligne « Approfondissement… » sous le bouton principal et les erreurs recomptées au fur et à mesure. Tout continue si l'on revient au profil, et se retrouve ici au retour.
- Le moteur en direct se met en pause pendant les deux étapes de l'analyse ; l'approfondissement, lui, **cède la place au moteur en direct** (« en pause pendant que Stockfish sert ailleurs ») et reprend quelques secondes après la fin de sa recherche.
- « Approfondir » quand l'analyse n'est que rapide et que rien ne l'approfondit (arrêté, rechargé).
- « Rejouer mes N erreurs » ouvre l'entraînement de la partie (le même lien que « Entraîner » dans les listes).

## Plus tard

- Enregistrer les variantes (par partie, dans le navigateur).
- Choix de la pièce à la promotion, menu sur un coup (supprimer, promouvoir une variante).

**Arrivée sur la page** : elle descend jusqu'à l'échiquier (l'en-tête et le lien de retour au-dessus). Sur ordinateur, l'échiquier est dimensionné pour que le graphique d'évaluation tienne aussi dans la fenêtre, dessous (`useBoardSize` avec `below`) ; sur une fenêtre de moins d'environ 770 px de haut, le panneau garde sa hauteur minimale (520 px) et le graphique peut dépasser. L'alignement est repris pendant 2 s (ce qui charge au-dessus, la restauration du défilement du routeur), sauf si l'utilisateur fait défiler, clique ou tape une touche entre-temps.
