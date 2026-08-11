"""
Modèle de données.

On utilise une seule table `storage_items`, qui fonctionne comme un grand
dictionnaire clé → valeur, avec une clé composite (key, shared).

Pourquoi ce choix plutôt qu'une table par module (contacts, biens, etc.) ?
Parce que le frontend (React) a été écrit pour appeler une API générique de
stockage (get/set/delete/list), exactement comme il le faisait avec le
stockage temporaire du navigateur. En gardant la même forme côté serveur,
on peut brancher une vraie base de données SANS toucher à la logique métier
du CRM (contacts, biens, mandats, pipeline...), qui reste entièrement dans
le frontend et dans `matching.py` (voir ce fichier pour la partie
"algorithme" en Python, plus simple à lire).

Chaque "valeur" stockée est une chaîne JSON (ex. la liste complète des
contacts). C'est volontairement simple : si votre CRM grossit beaucoup,
l'étape suivante logique serait de créer une vraie table `contacts`, une
table `biens`, etc., avec des colonnes typées - voir la section
"Pour aller plus loin" du README.
"""

from sqlalchemy import Column, String, Boolean, Text
from database import Base


class StorageItem(Base):
    __tablename__ = "storage_items"

    key = Column(String, primary_key=True)
    shared = Column(Boolean, primary_key=True, default=True)
    value = Column(Text, nullable=False)
