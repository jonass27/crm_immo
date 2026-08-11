"""
API du CRM Immo.

Ce backend remplace le stockage local du navigateur (localStorage) par une
vraie base de données partagée : tous les agents de l'agence, quel que soit
leur appareil, lisent et écrivent désormais dans la même base.

Deux familles d'endpoints :

1. `/api/storage/...` — le stockage générique clé/valeur qu'utilise le
   frontend React (contacts, biens, mandats, agenda, etc. y sont stockés
   sous forme de listes JSON). C'est la partie indispensable au
   fonctionnement de l'application.

2. `/api/tools/...` — des endpoints de démonstration qui exposent la
   logique métier écrite en Python dans `matching.py`, pour que vous
   puissiez la lire, la tester et la modifier facilement. Le frontend
   actuel ne les appelle pas encore (il calcule ces résultats côté
   navigateur en JavaScript pour rester réactif) ; libre à vous de les
   utiliser plus tard si vous préférez centraliser cette logique ici.

Sécurité : comme ce CRM contient des données personnelles de clients
(téléphones, e-mails), l'accès est protégé par une clé d'API simple
(variable d'environnement API_KEY). Le frontend doit envoyer cette même
clé dans l'en-tête `X-API-Key` de chaque requête.
"""

import os
from fastapi import FastAPI, Depends, HTTPException, Header, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import delete as sa_delete

from database import engine, get_db, Base
from models import StorageItem
import matching

# Crée les tables si elles n'existent pas encore
Base.metadata.create_all(bind=engine)

app = FastAPI(title="CRM Immo API", version="1.0.0")

# En production, on peut restreindre allow_origins à l'adresse exacte de
# votre site GitHub Pages (ex. "https://jonass27.github.io") plutôt que "*".
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

API_KEY = os.environ.get("API_KEY")  # si non définie, l'API reste ouverte (pratique pour tester en local)


def verifier_cle_api(x_api_key: str = Header(default=None)):
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Clé d'API invalide ou manquante.")


class ValeurStockage(BaseModel):
    value: str


@app.get("/")
def racine():
    return {"status": "ok", "service": "CRM Immo API"}


# ---------------------------------------------------------------------------
# Stockage générique (utilisé par le frontend React)
# ---------------------------------------------------------------------------

@app.get("/api/storage/{key}", dependencies=[Depends(verifier_cle_api)])
def lire(key: str, shared: bool = Query(True), db: Session = Depends(get_db)):
    item = db.query(StorageItem).filter_by(key=key, shared=shared).first()
    if not item:
        raise HTTPException(status_code=404, detail="Clé introuvable.")
    return {"key": item.key, "value": item.value, "shared": item.shared}


@app.put("/api/storage/{key}", dependencies=[Depends(verifier_cle_api)])
def ecrire(key: str, body: ValeurStockage, shared: bool = Query(True), db: Session = Depends(get_db)):
    item = db.query(StorageItem).filter_by(key=key, shared=shared).first()
    if item:
        item.value = body.value
    else:
        item = StorageItem(key=key, shared=shared, value=body.value)
        db.add(item)
    db.commit()
    return {"key": key, "value": body.value, "shared": shared}


@app.delete("/api/storage/{key}", dependencies=[Depends(verifier_cle_api)])
def supprimer(key: str, shared: bool = Query(True), db: Session = Depends(get_db)):
    db.execute(sa_delete(StorageItem).where(StorageItem.key == key, StorageItem.shared == shared))
    db.commit()
    return {"key": key, "deleted": True, "shared": shared}


@app.get("/api/storage", dependencies=[Depends(verifier_cle_api)])
def lister(prefix: str = Query(""), shared: bool = Query(True), db: Session = Depends(get_db)):
    items = db.query(StorageItem).filter(
        StorageItem.shared == shared, StorageItem.key.like(f"{prefix}%")
    ).all()
    return {"keys": [i.key for i in items], "prefix": prefix, "shared": shared}


# ---------------------------------------------------------------------------
# Endpoints pédagogiques : la logique métier en Python (voir matching.py)
# ---------------------------------------------------------------------------

class DemandeRapprochementContact(BaseModel):
    contact: dict
    biens: list[dict]


class DemandeRapprochementBien(BaseModel):
    bien: dict
    contacts: list[dict]


class DemandeStatsPipeline(BaseModel):
    pipeline: list[dict]
    agent_id: str | None = None


@app.post("/api/tools/biens-correspondants", dependencies=[Depends(verifier_cle_api)])
def biens_correspondants(demande: DemandeRapprochementContact):
    """Reçoit un contact et une liste de biens, renvoie les biens qui correspondent à ses critères."""
    return {"resultats": matching.biens_correspondant_au_contact(demande.contact, demande.biens)}


@app.post("/api/tools/acquereurs-potentiels", dependencies=[Depends(verifier_cle_api)])
def acquereurs_potentiels(demande: DemandeRapprochementBien):
    """Reçoit un bien et une liste de contacts, renvoie les contacts dont les critères correspondent."""
    return {"resultats": matching.contacts_correspondant_au_bien(demande.bien, demande.contacts)}


@app.post("/api/tools/stats-pipeline", dependencies=[Depends(verifier_cle_api)])
def stats_pipeline(demande: DemandeStatsPipeline):
    """Calcule le CA signé et la répartition du pipeline par étape."""
    etapes = ["Prospection", "Visite", "Offre", "Compromis", "Signature"]
    return {
        "ca_signe": matching.calculer_ca_signe(demande.pipeline, demande.agent_id),
        "repartition_par_etape": matching.repartition_pipeline_par_etape(demande.pipeline, etapes),
    }
