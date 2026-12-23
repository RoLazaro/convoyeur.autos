# Convoyeur.autos — Site vitrine de convoyage automobile

Site vitrine + **suivi de mission en temps réel**. Domaine et hébergement du site : **OVH** (domaine `convoyeur.autos` ; le domaine `convoyeur.info` chez Ikoula sera redirigé plus tard).

## Contenu

| Fichier | Rôle |
|---|---|
| `index.html` | Page d'accueil (hero, services, étapes, réassurance, avis) |
| `services.html` | Détail des 6 prestations + véhicules + zones |
| `tarifs.html` | 3 formules, estimateur de prix interactif, exemples, FAQ |
| `a-propos.html` | Présentation, valeurs, engagements, chiffres |
| `contact.html` | Formulaire de devis + coordonnées + FAQ |
| `mentions-legales.html` | Mentions légales et politique de confidentialité (modèle) |
| `suivi.html` | Suivi client en direct (carte, ETA, statut) — `?c=CODE` ou saisie du code |
| `chauffeur.html` | Page convoyeur : partage GPS du téléphone — `?t=TOKEN` |
| `admin.html` | Gestion des missions (création, liens, statuts, simulation) |
| `server/` | Serveur Node (site statique + API de suivi), zéro dépendance |
| `assets/css/tracking.css` | Styles des pages de suivi |
| `assets/vendor/leaflet/` | Leaflet 1.9.4 hébergé localement |
| `404.html` | Page d'erreur personnalisée |
| `assets/css/style.css` | Design complet, responsive |
| `assets/js/main.js` | Menu mobile, animations, compteurs, estimateur, formulaire |
| `assets/img/` | Favicon et visuel de partage |
| `robots.txt`, `sitemap.xml` | Référencement |

Aucune dépendance à installer : HTML/CSS/JS natifs. Seule exception : les polices Google Fonts (facultatives, une pile système de secours est prévue).

## Suivi temps réel

- `server/server.js` sert le site statique **et** l'API `/api/*` (aucune dépendance npm, Node ≥ 18).
- Lancer : `PORT=3002 DATA_DIR=/chemin/data ADMIN_TOKEN=... node server/server.js` (ou `pm2 start server/ecosystem.config.js`).
- Variables : `PORT` (défaut 3002), `HOST` (défaut 127.0.0.1), `DATA_DIR` (défaut `/root/convoyeur-autos/data`), `ADMIN_TOKEN` (sinon généré dans `DATA_DIR/admin_token.txt`), `PUBLIC_BASE` / `DRIVER_URL_BASE` (défaut : `https://convoyeur.autos` ; si vide, le domaine est déduit de la requête).
- Le chauffeur ouvre son lien `chauffeur.html?t=…` et appuie sur « Démarrer le suivi » : le GPS du téléphone envoie un point toutes les 20 s (ou dès 250 m). HTTPS obligatoire (géolocalisation).
- Le client ouvre `suivi.html?c=CV-XXXXX` (ou saisit le code) : carte Leaflet + fond OSM France (repli osm.org), trace, vitesse, distance restante, ETA, rafraîchi toutes les 15 s.
- `admin.html` : token administrateur, création de mission (géocodage Nominatim), liens client/chauffeur, changement de statut, simulation de points, suppression.
- RGPD : positions purgées au-delà de 7 jours (variable `PURGE_DAYS`), voir `mentions-legales.html` §4.

## Aperçu local

```bash
cd "/Users/joselazaro/Documents/Projet par défaut"
python3 -m http.server 8000
```

Puis ouvrez http://localhost:8000

## Mise en ligne sur Ikoula

1. **Hébergement** : dans l'extranet Ikoula, activez un hébergement web (mutualisé ou VPS) et relevez les identifiants FTP/SFTP.
2. **Envoi des fichiers** : connectez-vous avec FileZilla (ou Cyberduck) et déposez tout le contenu du dossier dans la racine web (`www`, `public_html` ou `httpdocs` selon l'offre). `index.html` doit se trouver à la racine.
3. **DNS** : dans la gestion du domaine `convoyeur.autos` :
   - enregistrement `A` pour `@` → adresse IP de l'hébergement ;
   - enregistrement `CNAME` pour `www` → `convoyeur.autos` (ou `A` vers la même IP).
   - Si vous utilisez les serveurs DNS Ikoula, la propagation prend généralement de quelques minutes à 24 h.
4. **HTTPS** : activez le certificat SSL gratuit (Let's Encrypt) dans le panneau d'hébergement, puis forcez la redirection HTTP → HTTPS.
5. **E-mail** : créez la boîte `contact@convoyeur.autos` et vérifiez qu'elle correspond bien au formulaire.

## À personnaliser avant la mise en ligne

- **Coordonnées** : téléphone `06 20 97 88 04` et e-mail `contact@convoyeur.autos` (présents dans toutes les pages et le JSON-LD de l'accueil).
- **Mentions légales** : remplacez tous les champs `[À compléter]` (raison sociale, SIRET, adresse, hébergeur, responsable de publication).
- **Chiffres et avis** : les statistiques (1 200 véhicules, 96 %, 4,9/5) et les témoignages sont des exemples marketing à ajuster à votre réalité.
- **Tarifs** : la grille (89 € + 0,95 €/km, etc.) et le calculateur sont des bases indicatives à valider.
- **Réseaux sociaux** : remplacez les liens `#` du pied de page.
- **Formulaire** : il ouvre actuellement la messagerie du visiteur avec un e-mail pré-rempli (aucun serveur requis). Pour recevoir les demandes directement, remplacez le handler dans `assets/js/main.js` par un service comme Formspree, Web3Forms ou un script PHP sur votre hébergement.
- **Visuel de partage** : `assets/img/og-cover.svg` peut être exporté en PNG 1200×630 (idéal pour les réseaux sociaux, qui acceptent mal le SVG).

## SEO déjà en place

- Titres et descriptions uniques par page, URL canoniques.
- Données structurées `ProfessionalService` sur l'accueil.
- `sitemap.xml`, `robots.txt`, Open Graph et Twitter Card.
- HTML sémantique, contrastes soignés, navigation clavier et libellés ARIA.

Après la mise en ligne : déclarez le site dans Google Search Console, créez une fiche Google Business Profile et vérifiez les Core Web Vitals.

## Personnalisation rapide du design

Les couleurs se changent dans `assets/css/style.css`, bloc `:root` :

```css
--navy: #08192b;   /* fonds sombres */
--blue: #1d7afc;   /* couleur d'accent */
--cyan: #43c6f5;   /* dégradés */
```

Le logo est un SVG inline (route stylisée) présent dans l'en-tête et le pied de page de chaque fichier HTML. Le favicon correspondant est `assets/img/favicon.svg`.
