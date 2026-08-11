"""
Logique métier du CRM, en Python.

Ce module traduit en Python les règles qui existent déjà côté frontend
(en JavaScript) — pour que vous puissiez lire, comprendre et modifier
facilement les règles de gestion du CRM, indépendamment de l'interface.

Il est exposé via deux endpoints "outils" dans main.py (/api/tools/...),
utilisables pour tester ces règles isolément (par exemple avec la
documentation interactive /docs). Le frontend actuel calcule encore ces
mêmes résultats de son côté en JavaScript pour rester réactif à l'écran ;
libre à vous, plus tard, de faire appel à ces endpoints Python à la place
si vous préférez centraliser la logique ici.
"""

from datetime import date, datetime
from typing import Optional


# Types de contacts pour lesquels on cherche un rapprochement avec un bien
TYPES_CHERCHANT_UN_BIEN = {"acheteur", "locataire", "investisseur"}


def bien_correspond_au_contact(contact: dict, bien: dict) -> bool:
    """
    Détermine si un bien correspond aux critères de recherche d'un contact.

    Règles (dans l'ordre où elles éliminent une correspondance) :
    - le contact doit être acheteur, locataire ou investisseur
    - le bien doit être encore disponible
    - la ville recherchée doit correspondre (si le contact en a précisé une)
    - le type de bien doit correspondre (si le contact en a précisé un)
    - le prix du bien doit être dans la fourchette de budget du contact
    - le bien doit avoir au moins le nombre de pièces minimum demandé
    """
    if contact.get("type") not in TYPES_CHERCHANT_UN_BIEN:
        return False
    if bien.get("statut") != "disponible":
        return False

    ville_recherchee = (contact.get("villeRecherchee") or "").strip().lower()
    if ville_recherchee and ville_recherchee not in (bien.get("ville") or "").lower():
        return False

    type_bien = contact.get("typeBien")
    if type_bien and bien.get("type") != type_bien:
        return False

    prix = _to_number(bien.get("prix"))
    budget_min = _to_number(contact.get("budgetMin"))
    budget_max = _to_number(contact.get("budgetMax"))
    if budget_max is not None and prix is not None and prix > budget_max:
        return False
    if budget_min is not None and prix is not None and prix < budget_min:
        return False

    pieces = _to_number(bien.get("pieces"))
    pieces_min = _to_number(contact.get("piecesMin"))
    if pieces_min is not None and pieces is not None and pieces < pieces_min:
        return False

    return True


def biens_correspondant_au_contact(contact: dict, biens: list[dict]) -> list[dict]:
    """Renvoie la liste des biens du catalogue qui correspondent aux critères d'un contact."""
    return [b for b in biens if bien_correspond_au_contact(contact, b)]


def contacts_correspondant_au_bien(bien: dict, contacts: list[dict]) -> list[dict]:
    """Renvoie la liste des contacts (acquéreurs potentiels) qui correspondent à un bien donné."""
    return [c for c in contacts if bien_correspond_au_contact(c, bien)]


def jours_avant(iso_date: Optional[str]) -> Optional[int]:
    """
    Nombre de jours restants avant une date donnée (peut être négatif si la
    date est passée). Utilisé pour les alertes de relance et les échéances
    de mandat.
    """
    if not iso_date:
        return None
    try:
        cible = datetime.fromisoformat(iso_date[:10]).date()
    except ValueError:
        return None
    return (cible - date.today()).days


def calculer_ca_signe(pipeline: list[dict], agent_id: Optional[str] = None) -> float:
    """
    Calcule le chiffre d'affaires (somme des commissions) des dossiers
    arrivés à l'étape "Signature". Si `agent_id` est précisé, ne compte
    que les dossiers de cet agent (vue "mon CA" plutôt que "CA agence").
    """
    total = 0.0
    for dossier in pipeline:
        if dossier.get("stage") != "Signature":
            continue
        if agent_id and dossier.get("agentId") != agent_id:
            continue
        total += _to_number(dossier.get("commission")) or 0
    return total


def repartition_pipeline_par_etape(pipeline: list[dict], etapes: list[str]) -> dict:
    """Compte le nombre de dossiers du pipeline pour chaque étape (pour le tableau de bord)."""
    return {etape: sum(1 for d in pipeline if d.get("stage") == etape) for etape in etapes}


def _to_number(value) -> Optional[float]:
    """Convertit une valeur (string, int, float, None) en nombre, ou None si impossible."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None
