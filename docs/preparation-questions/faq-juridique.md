# FAQ juridique — INWOOF

Réponses types aux questions juridiques et réglementaires. À adapter avec un professionnel du droit si besoin.

---

## RGPD et données personnelles

**Q : Comment INWOOF respecte-t-il le RGPD ?**

- **Consentement** : inscription avec acceptation des CGU et de la Politique de confidentialité. Bandeau cookies avec choix (essentiels / analytiques).
- **Finalités** : les données sont collectées pour fournir le service (compte, matching, messagerie, activités), assurer la sécurité (modération) et, le cas échéant, gérer les abonnements.
- **Droits** : accès, rectification, effacement, portabilité (export), opposition dans les limites prévues par la loi. Les options d’export et de suppression de compte sont disponibles dans Paramètres.
- **Durée** : conservation limitée au besoin du service ; suppression des données à la demande (compte supprimé).
- **Sous-traitants** : hébergement, paiement (Stripe) ; pas de vente de données à des tiers à des fins marketing.

**Q : Les cookies sont-ils conformes ?**

- Bandeau de consentement en place (CookieConsentBanner), stockage du choix (localStorage), lien vers la Politique de confidentialité. Tableaux des cookies (essentiels / analytiques) et base légale décrits dans la politique.

**Référence** : voir la Politique de confidentialité dans l’app et `docs/AUDIT_LANCEMENT_PUBLIC_FINAL.md` §6.

---

## CGU et responsabilité

**Q : Quel est le rôle juridique d’INWOOF ?**

- INWOOF agit comme **intermédiaire technique** : la plateforme met en relation les utilisateurs mais ne garantit pas la qualité, la sécurité ou la légalité des rencontres, saillies ou activités organisées entre eux. Les CGU précisent cette limitation de responsabilité.

**Q : Les utilisateurs doivent-ils avoir 18 ans ?**

- Oui. L’inscription est réservée aux personnes majeures (18 ans). Les CGU et le processus d’inscription le rappellent.

**Q : Qui est responsable en cas d’incident lors d’une balade ou d’une saillie ?**

- La responsabilité des actes lors des rencontres physiques incombe aux utilisateurs. INWOOF recommande la prudence et le respect des règles animales (voir page Règles animales) et des dispositions applicables (identification, vaccinations, etc.).

---

## Modération et blocage

**Q : Comment fonctionne la modération ?**

- **Signalement** : tout utilisateur peut signaler un profil ou un message. Les signalements sont traités par l’équipe.
- **Modération proactive** : les messages sont analysés (niveaux ALLOW / WARN / BLOCK). Les contenus graves (menaces, haine, doxxing, illégal) sont bloqués ; les insultes ciblées peuvent donner un avertissement (WARN).
- **Blocage** : un utilisateur peut bloquer un autre ; la modération peut suspendre ou supprimer un compte en cas de violation des CGU.

**Référence** : `docs/MODERATION_STRATEGY_2026.md` et page Modération dans l’app.

**Q : Les contenus modérés sont-ils stockés en clair ?**

- Non. Pour l’audit des violations, sont stockés un **hash** du contenu et les métadonnées (décision, score, règles déclenchées), pas le texte en clair, afin de limiter l’empreinte sur la vie privée.

---

## Hébergement et mentions légales

**Q : Où sont hébergées les données ?**

- Les données sont hébergées chez un hébergeur dont les coordonnées doivent figurer dans les **Mentions légales**. Avant mise en production, il faut remplacer les formulations du type « (Les coordonnées complètes peuvent être mises à jour…) » et « (Les informations d’hébergement…) » par les **vraies coordonnées** du responsable et de l’hébergeur.

**Référence** : `docs/AUDIT_LANCEMENT_PUBLIC_FINAL.md` §1 et §8.

---

## Données animaux et reproduction

**Q : Y a-t-il des obligations légales pour la reproduction d’animaux ?**

- INWOOF ne fournit pas de conseil juridique. Les utilisateurs sont responsables du respect du droit applicable : identification (puce, tatouage), vaccinations, réglementation des élevages (L. 214-6 et suivants du Code rural, etc.), contrats de saillie. La page « Règles animales » rappelle les bonnes pratiques et renvoie à la responsabilité des utilisateurs.

**Q : Les données de santé des animaux sont-elles sensibles ?**

- Les données renseignées (vaccinations, stérilisation, périodes de chaleur, etc.) sont traitées pour le service (matching, informations entre utilisateurs). Elles sont protégées comme le reste des données personnelles (sécurité, accès limité, pas de revente).

---

## Résumé

- **RGPD** : consentement, droits (accès, rectification, effacement, export), cookies, pas de vente de données.
- **CGU** : intermédiaire technique, responsabilité des utilisateurs pour les rencontres réelles.
- **Modération** : signalement, blocage, modération proactive ; stockage par hash pour l’audit.
- **Mentions légales** : à finaliser avec les coordonnées réelles et l’hébergeur avant lancement public.
