"""
Configuration de la base de données.

Par défaut, on utilise SQLite (un simple fichier `crm.db`), suffisant pour
démarrer sans rien installer. Pour passer à une vraie base PostgreSQL en
production (recommandé, car plus robuste et persistante chez la plupart des
hébergeurs), il suffit de définir la variable d'environnement DATABASE_URL,
par exemple :

    postgresql://utilisateur:motdepasse@hote:5432/nom_base

Aucune autre ligne du code n'a besoin de changer : SQLAlchemy s'adapte
automatiquement au type de base indiqué dans l'URL.
"""

import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./crm.db")

# `check_same_thread` n'est nécessaire que pour SQLite (utilisé en développement).
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Fournit une session de base de données pour chaque requête, puis la ferme proprement."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
