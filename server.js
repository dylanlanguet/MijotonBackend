const express = require('express');
const session = require('express-session');
const Keycloak = require('keycloak-connect');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ===========================================
// Integration HashiCorp Vault
// ===========================================

async function getVaultSecrets(path) {
    if (process.env.VAULT_ENABLED !== 'true') {
        return {};
    }
    try {
        const vault = require('node-vault')({
            apiVersion: 'v1',
            endpoint: process.env.VAULT_ADDR || 'http://localhost:8200',
            token: process.env.VAULT_TOKEN || 'dev-root-token',
        });
        const result = await vault.read(`secret/data/${path}`);
        return result.data.data;
    } catch (err) {
        console.warn(`Vault indisponible pour ${path}, utilisation env/defauts:`, err.message);
        return {};
    }
}

// ===========================================
// Demarrage du serveur
// ===========================================

(async () => {
    // Chargement des secrets depuis Vault (si active)
    const expressSecrets = await getVaultSecrets('mijoton/express');

    const sessionSecret = expressSecrets.session_secret
        || process.env.EXPRESS_SESSION_SECRET
        || 'my-secret';

    const CATEGORIES = [
        { value: 'entree', label: 'Entrée' },
        { value: 'plat', label: 'Plat' },
        { value: 'dessert', label: 'Dessert' },
        { value: 'cocktail', label: 'Cocktail' }
    ];

    const memoryStore = new session.MemoryStore();
    const keycloakConfig = {
        'realm': process.env.KEYCLOAK_REALM || 'mijoton',
        'auth-server-url': process.env.KEYCLOAK_URL || 'http://localhost:8080',
        'ssl-required': 'external',
        'resource': process.env.KEYCLOAK_CLIENT_ID || 'mijoton-api',
        'bearer-only': true,
        'confidential-port': 0
    };

    const keycloak = new Keycloak({ store: memoryStore }, keycloakConfig);

    app.use(session({
        secret: sessionSecret,
        resave: false,
        saveUninitialized: true,
        store: memoryStore
    }));

    app.use(keycloak.middleware());

    let recettes = [
        {
            id: 1,
            titre: "Salade César",
            description: "Une salade fraîche et savoureuse avec des croûtons et du parmesan",
            ingredients: ["Laitue romaine", "Parmesan", "Croûtons", "Sauce César", "Citron"],
            instructions: "Laver la laitue, ajouter les ingrédients, mélanger avec la sauce",
            categorie: "entree",
            tempsPreparation: 15,
            tempsCuisson: 0,
            image: "https://example.com/salade-cesar.jpg",
            auteur: "Chef Jean"
        },
        {
            id: 2,
            titre: "Poulet rôti aux herbes",
            description: "Poulet juteux rôti avec des herbes fraîches",
            ingredients: ["Poulet", "Thym", "Romarin", "Ail", "Beurre", "Sel", "Poivre"],
            instructions: "Préchauffer le four à 180°C, assaisonner le poulet, faire rôtir 1h",
            categorie: "plat",
            tempsPreparation: 20,
            tempsCuisson: 60,
            image: "https://example.com/poulet-roti.jpg",
            auteur: "Chef Marie"
        },
        {
            id: 3,
            titre: "Tarte aux pommes",
            description: "Tarte traditionnelle aux pommes caramélisées",
            ingredients: ["Pommes", "Pâte feuilletée", "Sucre", "Cannelle", "Beurre"],
            instructions: "Étaler la pâte, disposer les pommes, saupouder de sucre et cannelle, cuisson 40 min à 180°C",
            categorie: "dessert",
            tempsPreparation: 30,
            tempsCuisson: 40,
            image: "https://example.com/tarte-pommes.jpg",
            auteur: "Chef Jean"
        },
        {
            id: 4,
            titre: "Smoothie aux fruits rouges",
            description: "Boisson rafraîchissante et vitaminée",
            ingredients: ["Fraises", "Framboises", "Myrtilles", "Yaourt", "Miel"],
            instructions: "Mixer tous les ingrédients jusqu'à obtenir une consistance lisse",
            categorie: "cocktail",
            tempsPreparation: 10,
            tempsCuisson: 0,
            image: "https://example.com/smoothie.jpg",
            auteur: "Chef Marie"
        }
    ];

    let nextId = 5;

    app.get('/api/categories', (req, res) => {
        res.json(CATEGORIES);
    });

    app.get('/api/recettes', keycloak.protect(), (req, res) => {
        let result = [...recettes];

        if (req.query.q) {
            const query = req.query.q.toLowerCase();
            result = result.filter(r =>
                r.titre.toLowerCase().includes(query) ||
                r.description.toLowerCase().includes(query)
            );
        }

        if (req.query.categorie) {
            const categorie = req.query.categorie;
            result = result.filter(r => r.categorie === categorie);
        }

        res.json(result);
    });

    app.get('/api/recettes/:id', keycloak.protect(), (req, res) => {
        const id = parseInt(req.params.id);
        const recette = recettes.find(r => r.id === id);

        if (!recette) {
            return res.status(404).json({ message: "Recette non trouvée" });
        }

        res.json(recette);
    });

    app.post('/api/recettes', keycloak.protect(), (req, res) => {
        const nouvelleRecette = {
            id: nextId++,
            titre: req.body.titre,
            description: req.body.description,
            ingredients: req.body.ingredients,
            instructions: req.body.instructions,
            categorie: req.body.categorie,
            tempsPreparation: req.body.tempsPreparation,
            tempsCuisson: req.body.tempsCuisson,
            image: req.body.image,
            auteur: req.body.auteur
        };

        recettes.push(nouvelleRecette);
        res.status(201).json(nouvelleRecette);
    });

    app.put('/api/recettes/:id', keycloak.protect(), (req, res) => {
        const id = parseInt(req.params.id);
        const index = recettes.findIndex(r => r.id === id);

        if (index === -1) {
            return res.status(404).json({ message: "Recette non trouvée" });
        }

        recettes[index] = {
            ...recettes[index],
            titre: req.body.titre,
            description: req.body.description,
            ingredients: req.body.ingredients,
            instructions: req.body.instructions,
            categorie: req.body.categorie,
            tempsPreparation: req.body.tempsPreparation,
            tempsCuisson: req.body.tempsCuisson,
            image: req.body.image,
            auteur: req.body.auteur
        };

        res.json(recettes[index]);
    });

    app.delete('/api/recettes/:id', keycloak.protect(), (req, res) => {
        const id = parseInt(req.params.id);
        const index = recettes.findIndex(r => r.id === id);

        if (index === -1) {
            return res.status(404).json({ message: "Recette non trouvée" });
        }

        const supprimée = recettes.splice(index, 1)[0];
        res.json({ message: "Recette supprimée", recette: supprimée });
    });

    app.listen(PORT, () => {
        console.log(`Serveur démarré sur http://localhost:${PORT}`);
        if (process.env.VAULT_ENABLED === 'true') {
            console.log('Integration Vault : ACTIVE');
        } else {
            console.log('Integration Vault : DESACTIVEE (utilisation env/defauts)');
        }
    });
})();
