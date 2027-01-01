import React, { useState, useEffect } from "react";
import { getCardById } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CollectionCard, PokemonCard } from "@/types/pokemon";
import { Edit2, Trash, Plus, Heart, FileText } from "lucide-react";
import EditCardModal from "./EditCardModal";
import CardmarketPricePanel from "./CardmarketPricePanel";
import { getRarityBadgeStyle } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import {
  POKEMON_TYPES_MAP,
  RARITY_MAP,
  CONDITION_MAP,
  SUPERTYPE_MAP,
  SUBTYPE_MAP,
  type PokemonType,
  type CardRarity,
  type CardCondition,
  type CardSupertype,
  type CardSubtype,
} from "@/lib/constants";

// Función para normalizar claves de traducción
const normalizeTranslationKey = (key: string): string => {
  if (!key) return "";

  // Elimina espacios y convierte a minúsculas
  return key
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9]/g, ""); // Elimina caracteres especiales
};

interface CardDetailProps {
  card: PokemonCard | CollectionCard | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCollection?: (card: PokemonCard) => void;
  onAddToWishlist?: (card: PokemonCard) => void;
  onRemoveFromWishlist?: (card: PokemonCard) => void;
  onUpdate?: (cardData: any) => void;
  onRemove?: (cardId: string) => void;
  mode: "search" | "collection" | "wishlist";
  userPlan?: string;
}

const CardDetail: React.FC<CardDetailProps> = ({
  card,
  isOpen,
  onClose,
  onAddToCollection,
  onAddToWishlist,
  onRemoveFromWishlist,
  onUpdate,
  onRemove,
  mode = "search",
  userPlan = "aprendiz",
}) => {
  const [cardDetails, setCardDetails] = useState<PokemonCard | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [localCard, setLocalCard] = useState<CollectionCard | null>(null);
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { t } = useTranslation();

  const handleNotesClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsNotesModalOpen(true);
  };

  useEffect(() => {
    const loadCardDetails = async () => {
      if (!card) {
        setCardDetails(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLoadError(null);

      try {
        // Primero, intentamos usar los datos que ya tenemos en la carta
        // Esto evita mostrar un estado de carga si ya tenemos datos suficientes
        let initialCardData: PokemonCard | null = null;

        if ((mode === "wishlist" || mode === "search") && (card as PokemonCard).images) {
          // En modo wishlist, la carta ya suele tener todos los datos necesarios
          initialCardData = card as PokemonCard;
          // Asegurarse de preservar el wishlist_id
          if ((card as PokemonCard).wishlist_id) {
            initialCardData.wishlist_id = (card as PokemonCard).wishlist_id;
          }
          // Establecer los datos iniciales inmediatamente para evitar parpadeos
          setCardDetails(initialCardData);
        }

        // Luego, cargamos los datos completos de la API
        if (mode === "collection") {
          const collectionCard = card as CollectionCard;
          const cardId = collectionCard.card_id;

          if (!cardId) {
            console.warn("Missing card_id for collection card:", card);
            setLoadError(t("common.errorLoadingCard"));
            setIsLoading(false);
            return;
          }

          const details = await getCardById(cardId);
          if (!details) {
            console.error("No se pudieron cargar los detalles de la carta");
            setLoadError(t("common.cardUnavailable"));
            setIsLoading(false);
            return;
          }

          // Si es una carta no disponible, mostrar mensaje pero seguir con la UI
          if (details.name === "Card Unavailable") {
            setLoadError(t("common.cardUnavailable"));
          }

          // Crear un objeto con las propiedades necesarias para evitar errores de tipo
          const cardWithDetails = {
            ...details,
            id: collectionCard.id,
            // Añadir propiedades de la colección
            quantity: collectionCard.quantity,
            condition: collectionCard.condition,
            is_foil: collectionCard.is_foil,
            is_first_edition: collectionCard.is_first_edition,
            notes: collectionCard.notes,
          };

          setCardDetails(cardWithDetails as PokemonCard);
          setLocalCard(collectionCard);
        } else {
          // Con datos de la búsqueda ya se puede pintar el detalle; el fetch
          // completo sigue en segundo plano y si falla no bloquea la UI.
          if (initialCardData && mode === "wishlist") {
            setIsLoading(false);
            return;
          }

          const pokemonCard = card as PokemonCard;
          const details = pokemonCard.id
            ? await getCardById(pokemonCard.id)
            : null;

          if (!details && !pokemonCard) {
            console.error("No se pudieron cargar los detalles de la carta");
            setLoadError(t("common.cardUnavailable"));
            setIsLoading(false);
            return;
          }

          // Si es una carta no disponible, mostrar mensaje pero seguir con la UI
          if (details && details.name === "Card Unavailable") {
            setLoadError(t("common.cardUnavailable"));
          }

          // Preserve wishlist_id if it exists in the original card
          if (mode === "wishlist" && pokemonCard.wishlist_id) {
            setCardDetails({
              ...(details || pokemonCard),
              wishlist_id: pokemonCard.wishlist_id,
            });
          } else {
            setCardDetails(details || pokemonCard);
          }
        }
      } catch (error) {
        console.error("Error loading card details:", error);
        setLoadError(t("common.errorLoadingCard"));
        // Si ya pintamos la carta de la búsqueda, no la borramos por un
        // fallo del fetch de detalle: queda visible con el aviso de error.
      } finally {
        setIsLoading(false);
      }
    };

    if (isOpen && card) {
      loadCardDetails();
    } else {
      setCardDetails(null);
      setLocalCard(null);
      setIsLoading(false);
      setLoadError(null);
    }
  }, [card, isOpen, mode, t, reloadKey]);

  const handleRemove = (cardId: string) => {
    onRemove?.(cardId);
    onClose();
  };

  const handleAddToCollection = () => {
    if (onAddToCollection && cardDetails) {
      // Asegurarse de que cardDetails tenga toda la información necesaria
      const completeCard: PokemonCard = {
        ...cardDetails,
        id: cardDetails.id,
        name: cardDetails.name,
        images: cardDetails.images,
        set: cardDetails.set,
      };
      onAddToCollection(completeCard);
      onClose();
    }
  };

  const handleAddToWishlist = (card: PokemonCard) => {
    if (onAddToWishlist) {
      onAddToWishlist(card);
      onClose();
    }
  };

  const handleRemoveFromWishlist = (card: PokemonCard) => {
    if (onRemoveFromWishlist) {
      // Make sure we're passing the card with wishlist_id
      const cardWithWishlistId = {
        ...card,
        wishlist_id: card.wishlist_id,
      };
      onRemoveFromWishlist(cardWithWishlistId);
      onClose();
    }
  };

  const handleUpdate = async (cardData: {
    id: string;
    quantity: number;
    condition?: string;
    is_foil?: boolean;
    is_first_edition?: boolean;
    notes?: string;
  }) => {
    if (!onUpdate || !localCard) return;

    try {
      // Llamar a onUpdate sin esperar el resultado
      onUpdate({
        ...cardData,
        id: localCard.id,
      });

      // Actualizar la UI inmediatamente con los datos proporcionados
      // Esto evita esperar por la respuesta de la API
      const updatedData = {
        quantity: cardData.quantity,
        condition: cardData.condition,
        is_foil: cardData.is_foil,
        is_first_edition: cardData.is_first_edition,
        notes: cardData.notes,
      };

      // Actualizar cardDetails con type assertion para evitar errores
      setCardDetails((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...updatedData,
        } as PokemonCard;
      });

      // Actualizar localCard con type assertion para evitar errores
      setLocalCard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...updatedData,
        } as CollectionCard;
      });

      setIsEditModalOpen(false);
    } catch (error) {
      console.error("Error updating card:", error);
    }
  };

  // La función renderActions ya no es necesaria porque los botones se han movido debajo de la imagen

  // Agregar una validación temprana
  if (!cardDetails) {
    return (
      <Dialog
        open={isOpen}
        onOpenChange={(open) => !open && onClose()}
      >
        <DialogContent className="w-full max-w-[95vw] sm:max-w-3xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {isLoading ? t("common.loading") : t("common.error")}
            </DialogTitle>
            {loadError && (
              <DialogDescription className="text-amber-600">
                {loadError}
              </DialogDescription>
            )}
            {loadError && !isLoading && (
              <Button onClick={() => setReloadKey((k) => k + 1)}>
                {t("common.retry", { defaultValue: "Reintentar" })}
              </Button>
            )}
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent className="w-full max-w-[95vw] sm:max-w-3xl h-auto max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                {cardDetails.name}
                {cardDetails.rarity && (
                  <Badge
                    variant="outline"
                    className={getRarityBadgeStyle(cardDetails.rarity)}
                  >
                    {t(
                      `cardRarities.${normalizeTranslationKey(
                        cardDetails.rarity
                      )}`,
                      {
                        defaultValue:
                          RARITY_MAP[cardDetails.rarity as CardRarity] ||
                          cardDetails.rarity,
                      }
                    )}
                  </Badge>
                )}
                {mode === "collection" && localCard && (
                  <>
                    {localCard.quantity > 1 && (
                      <Badge
                        variant="outline"
                        className="bg-blue-50 text-blue-700 text-xs shrink-0"
                      >
                        x{localCard.quantity}
                      </Badge>
                    )}
                    {localCard.is_first_edition && (
                      <Badge
                        variant="outline"
                        className="bg-purple-50 text-purple-700 text-xs shrink-0"
                      >
                        1st
                      </Badge>
                    )}
                    {localCard.is_foil && (
                      <Badge
                        variant="outline"
                        className="bg-yellow-50 text-yellow-700 text-xs shrink-0"
                      >
                        ✨
                      </Badge>
                    )}
                    {localCard.notes && (
                      <Badge
                        variant="outline"
                        className="bg-gray-200 text-gray-700 text-xs shrink-0 cursor-pointer hover:bg-gray-100"
                        onClick={handleNotesClick}
                      >
                        <FileText className="h-3 w-3 mr-1" />
                        {t("card.notes")}
                      </Badge>
                    )}
                  </>
                )}
              </span>
            </DialogTitle>
            <DialogDescription>
              {cardDetails.name === "Card Unavailable" ? (
                <span className="text-amber-600">
                  {t("common.cardUnavailable")}
                </span>
              ) : (
                <>
                  {cardDetails.set?.name || t("common.unknownSet")} ·{" "}
                  {cardDetails.number || "N/A"}
                  {cardDetails.set?.printedTotal &&
                  cardDetails.set.printedTotal > 0
                    ? `/${cardDetails.set.printedTotal}`
                    : ""}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex gap-6 wrap flex-wrap justify-center">
            <div className="flex flex-col gap-4">
              <img
                src={cardDetails.images?.large || cardDetails.images?.small}
                alt={cardDetails.name}
                className="rounded-lg xxs:max-w-[300px] w-auto"
              />
              {mode === "collection" && (
                <Button
                  className="hover:font-bold w-full"
                  onClick={() => handleRemove(card.id)}
                >
                  <Trash className="h-4 w-4 mr-2" /> {t("common.remove")}
                </Button>
              )}
              {mode === "search" && (
                <div className="flex flex-col gap-2 mt-2">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => cardDetails && handleAddToCollection()}
                  >
                    <Plus className="h-4 w-4 mr-2" />{" "}
                    {t("card.addToCollection")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      cardDetails && handleAddToWishlist(cardDetails)
                    }
                    className="w-full"
                  >
                    <Heart className="h-4 w-4 mr-2 text-red-500 fill-current" />
                    {t("card.addToWishlist")}
                  </Button>
                </div>
              )}
              {mode === "wishlist" && (
                <div className="flex flex-col gap-2 mt-2">
                  <Button
                    variant="outline"
                    onClick={() => cardDetails && handleAddToCollection()}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4 mr-2" />{" "}
                    {t("card.addToCollection")}
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (cardDetails) {
                        // Ensure we have the wishlist_id from the original card
                        const originalCard = card as PokemonCard;
                        const cardWithWishlistId = {
                          ...cardDetails,
                          wishlist_id:
                            cardDetails.wishlist_id || originalCard.wishlist_id,
                        };
                        handleRemoveFromWishlist(cardWithWishlistId);
                      }
                    }}
                    className="w-full"
                  >
                    <Trash className="h-4 w-4 mr-2" />{" "}
                    {t("card.removeFromWishlist")}
                  </Button>
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-col ">
              {mode === "collection" && localCard && (
                <div className="p-4 bg-gray-200 rounded-lg">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="font-medium">
                      {t("collection.collectionDetails")}
                    </h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditModalOpen(true)}
                      className="gap-2"
                    >
                      <Edit2 className="h-4 w-4" /> {t("common.edit")}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="text-gray-500">{t("card.quantity")}:</div>
                    <div>{localCard.quantity}</div>
                    <div className="text-gray-500">{t("card.condition")}:</div>
                    <div>
                      {t(
                        `cardConditions.${normalizeTranslationKey(
                          localCard.condition
                        )}`,
                        {
                          defaultValue:
                            CONDITION_MAP[
                              localCard.condition as CardCondition
                            ] || t("card.conditionNearMint"),
                        }
                      )}
                    </div>
                    <div className="text-gray-500">{t("card.foil")}:</div>
                    <div>
                      {localCard.is_foil ? t("common.yes") : t("common.no")}
                    </div>
                    <div className="text-gray-500">
                      {t("card.firstEdition")}:
                    </div>
                    <div>
                      {localCard.is_first_edition
                        ? t("common.yes")
                        : t("common.no")}
                    </div>
                    {localCard.notes && (
                      <>
                        <div className="text-gray-500">{t("card.notes")}:</div>
                        <div>{localCard.notes}</div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex-1 space-y-4">
                <div>
                  <h3 className="text-lg font-medium mb-1">
                    {t("card.details")}
                  </h3>

                  {/* Mostrar mensaje si la carta no está disponible */}
                  {cardDetails.name === "Card Unavailable" && (
                    <div className="text-amber-600 text-sm font-medium mb-4 p-3 bg-amber-50 rounded-md border border-amber-200">
                      {t("common.cardUnavailable")}
                      <p className="mt-2 text-xs text-gray-600">
                        {t("common.cardUnavailableExplanation")}
                      </p>
                    </div>
                  )}

                  <div className="mt-4">
                    <CardmarketPricePanel card={cardDetails} />
                  </div>

                  <div className="grid grid-cols-2 gap-4 mt-4">
                    {cardDetails.types && cardDetails.types.length > 0 && (
                      <div>
                        <p className="text-sm text-gray-500">
                          {t("card.type")}
                        </p>
                        <p className="font-medium">
                          {cardDetails.types
                            .map((type) =>
                              t(`pokemonTypes.${type.toLowerCase()}`, {
                                defaultValue:
                                  POKEMON_TYPES_MAP[type as PokemonType] ||
                                  type,
                              })
                            )
                            .join(", ")}
                        </p>
                      </div>
                    )}

                    {cardDetails.supertype && (
                      <div>
                        <p className="text-sm text-gray-500">
                          {t("card.supertype")}
                        </p>
                        <p className="font-medium">
                          {t(
                            `cardSupertypes.${cardDetails.supertype.toLowerCase()}`,
                            { defaultValue: cardDetails.supertype }
                          )}
                        </p>
                      </div>
                    )}

                    {cardDetails.subtypes &&
                      cardDetails.subtypes.length > 0 && (
                        <div>
                          <p className="text-sm text-gray-500">
                            {t("card.subtype")}
                          </p>
                          <p className="font-medium">
                            {cardDetails.subtypes
                              .map((subtype) =>
                                t(
                                  `cardSubtypes.${subtype
                                    .toLowerCase()
                                    .replace(/\s+/g, "")}`,
                                  { defaultValue: subtype }
                                )
                              )
                              .join(", ")}
                          </p>
                        </div>
                      )}

                    {cardDetails.rarity && (
                      <div>
                        <p className="text-sm text-gray-500">
                          {t("card.rarity")}
                        </p>
                        <p className="font-medium">
                          {t(
                            `cardRarities.${cardDetails.rarity
                              .toLowerCase()
                              .replace(/\s+/g, "")}`,
                            { defaultValue: cardDetails.rarity }
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {cardDetails.abilities && cardDetails.abilities.length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium mb-1">
                      {t("card.abilities")}
                    </h3>
                    <div className="space-y-2">
                      {cardDetails.abilities.map((ability, index) => (
                        <div
                          key={index}
                          className="p-2 bg-gray-200 rounded-md"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{ability.name}</span>
                            {ability.type && (
                              <Badge
                                variant="outline"
                                className="bg-blue-50 text-blue-700"
                              >
                                {ability.type}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm mt-1">{ability.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cardDetails.attacks && cardDetails.attacks.length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium mb-1">
                      {t("card.attacks")}
                    </h3>
                    <div className="space-y-2">
                      {cardDetails.attacks.map((attack, index) => (
                        <div
                          key={index}
                          className="p-2 bg-gray-200 rounded-md"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{attack.name}</span>
                              {attack.damage && (
                                <span className="text-red-600 font-bold">
                                  {attack.damage}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center">
                              {attack.cost &&
                                attack.cost.map((type, i) => (
                                  <span
                                    key={i}
                                    className="inline-block w-5 h-5 mr-1"
                                  >
                                    <img
                                      src={`/images/energy/${type.toLowerCase()}.png`}
                                      alt={type}
                                      className="w-full h-full object-contain"
                                      title={type}
                                    />
                                  </span>
                                ))}
                            </div>
                          </div>
                          {attack.text && (
                            <p className="text-sm mt-1">{attack.text}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cardDetails.rules && cardDetails.rules.length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium mb-1">
                      {t("card.rules")}
                    </h3>
                    <div className="space-y-2">
                      {cardDetails.rules.map((rule, index) => (
                        <p
                          key={index}
                          className="text-sm p-2 bg-gray-200 rounded-md"
                        >
                          {rule}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex justify-start gap-16">
                  {cardDetails.weaknesses &&
                    cardDetails.weaknesses.length > 0 && (
                      <div>
                        <h3 className="text-sm font-medium mb-1">
                          {t("card.weaknesses")}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {cardDetails.weaknesses.map((weakness, index) => (
                            <Badge
                              key={index}
                              variant="outline"
                              className="bg-red-50 text-red-700"
                            >
                              <img
                                src={`/images/energy/${weakness.type.toLowerCase()}.png`}
                                alt={weakness.type}
                                className="w-4 h-4 mr-1 border-slate-900"
                                title={weakness.type}
                              />
                              {weakness.value}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                  {cardDetails.resistances &&
                    cardDetails.resistances.length > 0 && (
                      <div>
                        <h3 className="text-sm font-medium mb-1">
                          {t("card.resistances")}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {cardDetails.resistances.map((resistance, index) => (
                            <Badge
                              key={index}
                              variant="outline"
                              className="bg-green-50 text-green-700"
                            >
                              <img
                                src={`/images/energy/${resistance.type.toLowerCase()}.png`}
                                alt={resistance.type}
                                className="w-4 h-4 mr-1"
                                title={resistance.type}
                              />
                              {resistance.value}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                  {cardDetails.retreatCost &&
                    cardDetails.retreatCost.length > 0 && (
                      <div>
                        <h3 className="text-sm font-medium mb-1">
                          {t("card.retreatCost")}
                        </h3>
                        <div className="flex items-center">
                          {cardDetails.retreatCost.map((type, index) => (
                            <img
                              key={index}
                              src={`/images/energy/${type.toLowerCase()}.png`}
                              alt={type}
                              className="w-5 h-5 mr-1"
                              title={type}
                            />
                          ))}
                          <span className="ml-2">
                            ({cardDetails.retreatCost.length})
                          </span>
                        </div>
                      </div>
                    )}
                </div>
                {/* Los botones de acción se han movido debajo de la imagen */}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Notas */}
      <Dialog
        open={isNotesModalOpen}
        onOpenChange={setIsNotesModalOpen}
      >
        <DialogContent className="mr-8 w-[280px] sm:w-[425px] rounded-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {t("card.notes")} - {cardDetails.name}
            </DialogTitle>
            <DialogDescription>
              {t("card.notesDescription", {
                defaultValue: "View and manage notes for this card",
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 text-sm text-gray-700 whitespace-pre-wrap">
            {(card as CollectionCard).notes}
          </div>
        </DialogContent>
      </Dialog>

      {mode === "collection" && localCard && (
        <EditCardModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          card={localCard}
          onSave={handleUpdate}
        />
      )}
    </>
  );
};

export default CardDetail;
