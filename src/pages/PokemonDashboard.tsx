import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "../../supabase/auth";
import { supabase } from "../../supabase/supabase";
import {
  searchCards,
  getSets,
  getTypes,
  getRarities,
  getCardById,
} from "@/lib/api";
import Sidebar from "../components/features/dashboard/layout/Sidebar";
import SearchFilters from "../components/features/pokemon/SearchFilters";
import CardGrid from "../components/features/pokemon/CardGrid";
import CardDetail from "../components/features/pokemon/CardDetail";
import AddToCollectionDialog from "../components/features/pokemon/AddToCollectionDialog";
import CollectionList from "../components/features/pokemon/CollectionList";
import CollectionDetail from "../components/features/pokemon/CollectionDetail";
import CollectionDialog from "../components/features/pokemon/CollectionDialog";
import OnboardingModal from "../components/features/onboarding/OnboardingModal";
import WishlistGrid from "../components/features/pokemon/WishlistGrid";
import SetCompletionPanel from "../components/features/pokemon/SetCompletionPanel";
import PortfolioValuePanel from "../components/features/pokemon/PortfolioValuePanel";
import PriceAlertsPanel from "../components/features/pokemon/PriceAlertsPanel";
import EuToolsPanel from "../components/features/pokemon/EuToolsPanel";
import Footer from "./Footer";
import {
  Collection,
  CollectionCard,
  PokemonCard,
  PokemonCardSearchParams,
} from "@/types/pokemon";
import { Database, Heart, Search, User, Layers, Coins, Bell } from "lucide-react";
import { RealtimeChannel } from "@supabase/supabase-js";
import MainHeader from "../components/layout/MainHeader";
import AccountSection from "../components/features/dashboard/AccountSection";
import DeleteConfirmationDialog from "@/components/ui/DeleteConfirmationDialog";
import { NoDefaultCollectionDialog } from "../components/features/pokemon/NoDefaultCollectionDialog";
import { useSubscription } from "@/hooks/useSubscription";
import { PLAN_FEATURES, SubscriptionPlan } from "@/lib/stripe";
import { toPlanType } from "@/types/subscription";
import { PlanChangeDialog } from "@/components/features/subscription/PlanChangeDialog";
import { SubscriptionLimitModal } from "@/components/features/subscription/SubscriptionLimitModal";
import { NoActiveSubscriptionModal } from "@/components/features/subscription/NoActiveSubscriptionModal";
import PricingPage from "./pricing";
import { normalizeCardId } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { useLocalization } from "@/hooks/useLocalization";

/**
 * Carta construida desde el snapshot guardado al añadirla (name/set_name/
 * image_url). Si la API no resuelve el detalle, la colección/deseos deben
 * seguir mostrando la carta real, no «Card Unavailable» (QA 2026-12-31).
 */
function snapshotCard(row: {
  card_id: string;
  name?: string | null;
  set_name?: string | null;
  image_url?: string | null;
}): PokemonCard | null {
  if (!row.name && !row.image_url) return null;
  return {
    id: row.card_id,
    name: row.name || row.card_id,
    number: row.card_id.split("-").pop() || "",
    set: { name: row.set_name || "", printedTotal: 0 } as any,
    supertype: "Pokémon",
    subtypes: [],
    types: [],
    images: {
      small: row.image_url || "/images/card-placeholder.svg",
      large: row.image_url || "/images/card-placeholder.svg",
    },
  } as PokemonCard;
}

// Eliminar esta línea que está causando el error
// const { t } = useTranslation();

export default function PokemonDashboard() {
  // Mover la llamada a useTranslation dentro del componente
  const { t } = useTranslation();
  const { currentLanguage } = useLocalization();
  // 1. Context Hooks
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { subscription, isLoading: isSubscriptionLoading } = useSubscription();
  // const location = useLocation(); // No se utiliza

  // Definir los elementos de navegación dentro del componente
  const defaultNavItems = [
    {
      icon: <Database size={18} />,
      label: t("navigation.collection"),
      id: "My Collection",
    },
    {
      icon: <Heart size={18} />,
      label: t("navigation.wishlist"),
      id: "Wishlist",
    },
    {
      icon: <Search size={18} />,
      label: t("navigation.search"),
      id: "Search Cards",
    },
    {
      icon: <Layers size={18} />,
      label: t("navigation.setCompletion"),
      id: "Set Completion",
    },
    {
      icon: <Coins size={18} />,
      label: t("navigation.portfolioValue"),
      id: "Portfolio Value",
    },
    {
      icon: <Bell size={18} />,
      label: t("navigation.priceAlerts"),
      id: "Price Alerts",
    },
    { icon: <User size={18} />, label: t("navigation.account"), id: "Account" },
  ];

  // 2. ALL State declarations
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Secuencia de búsqueda: solo la última respuesta puede pintar (una
  // respuesta lenta anterior pisaba a la nueva y daba falsos ceros).
  const searchSeqRef = useRef(0);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState(false);
  // Cartas con alta en deseos en curso: el doble clic duplicaba filas.
  const wishlistInFlightRef = useRef<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollection, setSelectedCollection] =
    useState<Collection | null>(null);
  const [isCollectionLoading, setIsCollectionLoading] = useState(false);
  const [isCollectionDialogOpen, setIsCollectionDialogOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<Collection | null>(
    null
  );
  const [isNoDefaultCollectionDialogOpen, setIsNoDefaultCollectionDialogOpen] =
    useState(false);
  const [deleteConfirmationState, setDeleteConfirmationState] = useState({
    isOpen: false,
    collectionId: "",
    collectionName: "",
  });
  // Misma forma que consume SearchFilters (searchTerm/type/set/...): antes
  // el estado inicial era {name, types} y los campos reales se añadían al
  // teclear, dejando la búsqueda automática con estado a medio actualizar.
  const [searchParams, setSearchParams] = useState<any>({
    searchTerm: "",
    type: "all",
    set: "all",
    rarity: "all",
    supertype: "all",
    subtype: "all",
    sortBy: "name_asc",
    orderBy: "name",
    page: 1,
    pageSize: 20,
  });
  // Espejo síncrono para calcular el siguiente estado sin efectos dentro
  // del updater de setState (React puede ejecutarlo más tarde o dos veces).
  const searchParamsRef = useRef(searchParams);
  const [searchResults, setSearchResults] = useState<PokemonCard[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedCard, setSelectedCard] = useState<PokemonCard | null>(null);
  const [isCardDetailOpen, setIsCardDetailOpen] = useState(false);
  const [isAddToCollectionOpen, setIsAddToCollectionOpen] = useState(false);
  // Variable eliminada: selectedCollectionCard
  const [pendingQuickAddCard, setPendingQuickAddCard] =
    useState<PokemonCard | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [sets, setSets] = useState<{ id: string; name: string }[]>([]);
  const [types, setTypes] = useState<string[]>([]);

  // FIX: Use plan_type instead of status - cast to access plan_type
  // Default to "aprendiz" (database format) when no subscription exists
  const planType = (subscription as any)?.plan_type ? toPlanType((subscription as any).plan_type) : toPlanType("aprendiz");
  // DEBUG - Final planType used
  const [rarities, setRarities] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [wishlistCards, setWishlistCards] = useState<PokemonCard[]>([]);
  const [isWishlistLoading, setIsWishlistLoading] = useState(false);
  const [activeSection, setActiveSection] = useState("My Collection");
  // Variable eliminada: subscriptionStatus
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [isNoSubscriptionModalOpen, setIsNoSubscriptionModalOpen] =
    useState(false);
  const [lastAttemptedAction, setLastAttemptedAction] = useState("");
  const [limitError, setLimitError] = useState<{
    message: string;
    type: "cards" | "collections" | "wishlist" | string;
  }>({ message: "", type: "" });
  // Variable eliminada: isPlanChangeDialogOpen
  const [isPlanDialogOpen, setIsPlanDialogOpen] = useState(false);

  // 3. Define getCollectionCards first
  const getCollectionCards = useCallback(
    async (collectionId: string): Promise<CollectionCard[]> => {
      try {
        const { data, error } = await supabase
          .from("collection_cards")
          .select("*")
          .eq("collection_id", collectionId);

        if (error) throw error;

        if (!data || data.length === 0) return [];

        const typedData = data as unknown as CollectionCard[];

        const cardsWithDetails = await Promise.all(
          typedData.map(async (collectionCard) => {
            try {
              // Normalizar el ID de la carta antes de buscarla
              const normalizedCardId = normalizeCardId(collectionCard.card_id);
              // Snapshot primero: pedir el detalle a la API por cada carta
              // de cada colección hacía la carga inicial >20 s con
              // pokemontcg.io lento, pese a tener name/set_name/image_url
              // guardados (QA ronda 4). Solo se pide detalle si falta
              // snapshot; el detalle completo se carga al abrir la carta.
              const snap = snapshotCard(collectionCard);
              let cardDetails =
                snap && snap.name !== normalizedCardId && collectionCard.image_url
                  ? snap
                  : await getCardById(normalizedCardId).catch(() => null);
              if (!cardDetails || cardDetails.name === "Card Unavailable") {
                cardDetails = snap || cardDetails;
              }

              if (!cardDetails) {
                console.warn(
                  `Card details not found for ID: ${normalizedCardId}`
                );
                return null;
              }

              return {
                ...cardDetails,
                id: collectionCard.id,
                collection_id: collectionId,
                card_id: normalizedCardId, // Usar el ID normalizado
                quantity: collectionCard.quantity,
                condition: collectionCard.condition,
                is_foil: collectionCard.is_foil,
                is_first_edition: collectionCard.is_first_edition,
                language: collectionCard.language,
                notes: collectionCard.notes,
                created_at: collectionCard.created_at,
              } as CollectionCard;
            } catch (error) {
              console.error(
                `Error fetching card details for ${collectionCard.card_id}:`,
                error
              );
              const snap = snapshotCard(collectionCard);
              return snap
                ? ({
                    ...snap,
                    id: collectionCard.id,
                    collection_id: collectionId,
                    card_id: normalizeCardId(collectionCard.card_id),
                    quantity: collectionCard.quantity,
                    condition: collectionCard.condition,
                    is_foil: collectionCard.is_foil,
                    is_first_edition: collectionCard.is_first_edition,
                    language: collectionCard.language,
                    notes: collectionCard.notes,
                    created_at: collectionCard.created_at,
                  } as CollectionCard)
                : null;
            }
          })
        );

        // Convertir el tipo de retorno para que coincida con CollectionCard
        return cardsWithDetails.filter(
          (card): card is CollectionCard => card !== null
        );
      } catch (error) {
        console.error("Error in getCollectionCards:", error);
        throw error;
      }
    },
    []
  );

  // 4. Then define getCollections which uses getCollectionCards
  const getCollections = useCallback(async () => {
    setIsCollectionLoading(true);
    try {
      const { data, error } = await supabase
        .from("collections")
        .select("*")
        .eq("user_id", user?.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      if (!data || data.length === 0) {
        setCollections([]);
        return;
      }

      const collectionsWithCards = await Promise.all(
        data.map(async (collection) => {
          const cards = await getCollectionCards(collection.id);
          return {
            ...collection,
            cards: cards || [],
          };
        })
      );

      setCollections(collectionsWithCards);
    } catch (error) {
      console.error("Error fetching collections:", error);
      toast({
        title: t("common.error"),
        description: t("collection.errors.loadFailed"),
        variant: "destructive",
      });
    } finally {
      setIsCollectionLoading(false);
    }
  }, [user?.id, toast, getCollectionCards]);

  // 4. Helper functions and other callbacks
  // Función eliminada: getSubscriptionStatus

  const checkOnboardingStatus = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from("users")
        .select("has_seen_onboarding")
        .eq("id", user.id)
        .single();

      if (error) {
        if (error.code === "PGRST116") {
          // No se encontró el usuario, vamos a crearlo
          const { error: insertError } = await supabase.from("users").insert([
            {
              id: user.id,
              email: user.email || "",
              full_name: user.user_metadata?.full_name || "Usuario",
              has_seen_onboarding: false,
              preferred_lang: user.user_metadata?.preferred_lang || "es",
            } as any,
          ]);

          if (insertError) {
            console.error("Error inserting user:", insertError);
            return;
          }

          setShowOnboarding(true);
          return;
        }
        throw error;
      }
      setShowOnboarding(!data?.has_seen_onboarding);
    } catch (error) {
      console.error("Error checking onboarding status:", error);
    }
  }, [user]);

  // 5. All useCallback declarations
  const validateResourceLimit = useCallback(
    async (
      resourceType: "wishlist" | "collection_cards" | "collections",
      userId: string,
      quantity: number = 1
    ) => {
      try {
        // If subscription is loading, wait for it to complete instead of returning early
        // This prevents showing the "Verifying subscription status..." message
        if (isSubscriptionLoading) {

          // We'll continue with the validation, assuming the subscription will be loaded by the time we need it
        }

        if (!subscription || subscription.status !== "active") {
          const actionMap = {
            wishlist: t("subscription.actions.addToWishlist"),
            collection_cards: t("subscription.actions.addToCollection"),
            collections: t("subscription.actions.createCollections"),
          };
          setLastAttemptedAction(actionMap[resourceType]);
          setIsNoSubscriptionModalOpen(true);
          return {
            valid: false,
            error: t("subscription.requiredTitle", "Subscription required"),
          };
        }

        // If subscription is still loading after our attempt to wait, return early
        if (isSubscriptionLoading || !subscription) {

          return { valid: true, error: null, limitType: null };
        }

        // DEBUG: Agregar logs para investigar el problema del plan
  // DEBUG - Subscription object, status y plan_type
        // Seleccionar la tabla correcta según el tipo de recurso
        const tableName =
          resourceType === "wishlist"
            ? "wishlist_cards"
            : resourceType === "collections"
            ? "collections"
            : "collection_cards";

        // Obtener el conteo actual
        let count = 0;
        let error = null;

        if (resourceType === "collection_cards") {
          // Para collection_cards, necesitamos primero obtener las colecciones del usuario
          // y luego contar las cartas en esas colecciones, considerando la cantidad de cada carta

          const { data: userCollections, error: collectionsError } =
            await supabase
              .from("collections")
              .select("id")
              .eq("user_id", userId);

          if (collectionsError) {
            console.error(
              `Error al obtener colecciones del usuario:`,
              collectionsError
            );
            throw collectionsError;
          }



          if (userCollections && userCollections.length > 0) {
            const collectionIds = userCollections.map((c) => c.id);


            // Obtener todas las cartas con sus cantidades
            const { data: cards, error: cardsError } = await supabase
              .from("collection_cards")
              .select("quantity")
              .in("collection_id", collectionIds);

            if (cardsError) {
              console.error(`Error al obtener cartas:`, cardsError);
              throw cardsError;
            }

            // Sumar las cantidades de todas las cartas
            const totalQuantity =
              cards?.reduce((sum, card) => sum + (card.quantity || 1), 0) || 0;



            count = totalQuantity;
            error = cardsError;
          } else {

          }
        } else {
          // Para wishlist_cards y collections, podemos filtrar directamente por user_id

          const { count: itemCount, error: itemError } = await (supabase as any)
            .from(tableName)
            .select("*", { count: "exact", head: true })
            .eq("user_id", userId);


          count = itemCount || 0;
          error = itemError;
        }

        if (error) {
          console.error(`Error al contar ${resourceType}:`, error);
          throw error;
        }

        const currentCount = count || 0;

        // Registros de depuración detallados para entender qué está pasando
        const maxValue =
          resourceType === "collections"
            ? PLAN_FEATURES[planType.toUpperCase()]?.maxCollections
            : resourceType === "wishlist"
            ? PLAN_FEATURES[planType.toUpperCase()]?.maxWishlist
            : PLAN_FEATURES[planType.toUpperCase()]?.maxCards;

        // VALIDATION DEBUG - resourceType, planType, maxValue, currentCount, quantity



        // Verificar directamente si estamos en el límite o lo superamos

        // Corregir el problema con el límite de colecciones
        // Si currentCount + quantity es mayor que maxValue, no es válido
        // Para colecciones, verificamos si currentCount >= maxValue (sin sumar quantity)
        // porque estamos verificando antes de crear una nueva colección
        // IMPORTANTE: Si maxValue es -1, significa ilimitado, por lo que nunca se excede el límite
        const willExceedLimit = maxValue === -1 ? false :
          resourceType === "collections"
            ? currentCount >= maxValue
            : currentCount + quantity > maxValue;



        if (willExceedLimit) {
          // Obtener el nombre del plan traducido
          const planName = t(`plans.${planType.toLowerCase()}`);

          // Obtener el tipo de recurso traducido
          const resourceTypeText =
            resourceType === "collections"
              ? t("limits.collections")
              : resourceType === "wishlist"
              ? t("limits.wishlist")
              : t("limits.cards");

          // Crear el mensaje de error usando traducciones
          // Para planes ilimitados (maxValue === -1), mostrar "unlimited" en lugar de -1
          const limitText = maxValue === -1 ? t("common.unlimited", "unlimited") : maxValue;
          const errorMessage = t("subscription.limitReachedMessage", {
            limit: limitText,
            type: resourceTypeText,
            plan: planName,
          });

          return {
            valid: false,
            error: errorMessage,
            limitType:
              resourceType === "collections"
                ? "collections"
                : resourceType === "wishlist"
                ? "wishlist"
                : "cards",
          };
        }

        return { valid: true, error: null, limitType: null };
      } catch (error) {
        console.error("Error validating limit:", error);
        return {
          valid: false,
          error: t(
            "subscription.errors.validationFailed",
            "Error validating subscription limits"
          ),
        };
      }
    },
    [subscription, isSubscriptionLoading]
  );

  const fetchWishlist = useCallback(async () => {
    setIsWishlistLoading(true);
    try {
      const { data: wishlistData, error } = await (supabase as any)
        .from("wishlist_cards") // Nombre correcto de la tabla
        // * para traer el snapshot (name/set_name/image_url) cuando la
        // migración esté aplicada, sin romper antes de aplicarla.
        .select("*")
        .eq("user_id", user?.id);

      const typedWishlistData = wishlistData as any[];

      if (error) {
        console.error("Error fetching wishlist:", error);
        throw error;
      }

      if (!typedWishlistData || typedWishlistData.length === 0) {
        setWishlistCards([]);
        return;
      }

      const cardsWithDetails = await Promise.all(
        typedWishlistData.map(async (item) => {
          try {
            // Snapshot primero, igual que en colección (carga >20 s).
            const snap = snapshotCard(item);
            let cardDetails =
              snap && item.name && item.image_url
                ? snap
                : await getCardById(item.card_id).catch(() => null);
            if (!cardDetails || cardDetails.name === "Card Unavailable") {
              cardDetails = snap || cardDetails;
            }
            if (!cardDetails) return null;
            return {
              ...cardDetails,
              wishlist_id: item.id,
              date_added: item.date_added,
            };
          } catch (error) {
            console.error(
              `Error fetching details for card ${item.card_id}:`,
              error
            );
            return null;
          }
        })
      );

      const validCards = cardsWithDetails.filter(
        (
          card
        ): card is PokemonCard & {
          wishlist_id: string;
          date_added: string;
        } => card !== null
      );

      setWishlistCards(validCards);
    } catch (error) {
      console.error("Error fetching wishlist:", error);
      toast({
        title: t("common.error"),
        description: t("wishlist.errors.loadFailed"),
        variant: "destructive",
      });
    } finally {
      setIsWishlistLoading(false);
    }
  }, [user?.id, toast]);

  const handleAddToWishlist = useCallback(
    async (card: PokemonCard) => {
      // Doble clic: la segunda llamada sale antes de tocar la BD; sin
      // esto ambas pasaban el check de existente e insertaban dos filas.
      if (wishlistInFlightRef.current.has(card.id)) return;
      wishlistInFlightRef.current.add(card.id);
      try {
        if (!user?.id) {
          setLimitError({
            message: t("auth.loginRequiredForWishlist"),
            type: "wishlist",
          });
          setIsLimitModalOpen(true);
          return;
        }

        const { valid, error: limitError } = await validateResourceLimit(
          "wishlist",
          user.id
        );

        if (!valid) {
          setLimitError({
            message: limitError || "",
            type: "wishlist",
          });
          setIsLimitModalOpen(true);
          return;
        }

        const { data: existingCard } = await (supabase as any)
          .from("wishlist_cards")
          .select("*")
          .eq("user_id", user.id)
          .eq("card_id", card.id)
          .maybeSingle();

        if (existingCard) {
          toast({
            title: t("wishlist.alreadyInWishlist"),
            description: t("wishlist.cardAlreadyExists"),
          });
          return;
        }

        const wishlistRow = {
          user_id: user.id,
          card_id: card.id,
          date_added: new Date().toISOString(),
        };
        // Snapshot para pintar sin depender de la API; si la migración de
        // columnas aún no está aplicada, reintentar sin snapshot.
        let { error: insertError } = await supabase
          .from("wishlist_cards")
          .insert({
            ...wishlistRow,
            name: card.name,
            set_name: card.set?.name,
            image_url: card.images?.small || card.images?.large,
          } as any);
        if (insertError) {
          ({ error: insertError } = await supabase
            .from("wishlist_cards")
            .insert(wishlistRow));
        }
        if (insertError) throw insertError;

        // Toast removido - la acción es visible en la UI

        // Refrescar la lista de deseos inmediatamente
        await fetchWishlist();
      } catch (error) {
        console.error("Error adding to wishlist:", error);
        toast({
          title: t("common.error"),
          description: t("wishlist.errors.addFailed"),
          variant: "destructive",
        });
      } finally {
        wishlistInFlightRef.current.delete(card.id);
      }
    },
    [user, toast, navigate, validateResourceLimit, fetchWishlist]
  );

  // 6. Effects
  useEffect(() => {
    if (!user) {
      navigate("/login");
      return;
    }

    const initializeDashboard = async () => {
      try {
        setIsLoading(true);
        await Promise.all([getCollections(), checkOnboardingStatus()]);

        // Verificar si el usuario necesita ver el onboarding (guardado en localStorage por LoginForm)
        const needsOnboarding = localStorage.getItem("needs_onboarding");
        if (needsOnboarding === "true") {
          // Mostrar el onboarding
          setShowOnboarding(true);
          // Eliminar la marca de localStorage para que no se muestre de nuevo
          localStorage.removeItem("needs_onboarding");
        }
      } catch (error) {
        console.error("Error initializing dashboard:", error);
      } finally {
        setIsLoading(false);
      }
    };

    initializeDashboard();
  }, [user, navigate, getCollections, checkOnboardingStatus]);

  // Efecto eliminado: actualización de subscriptionStatus

  useEffect(() => {
    const loadFilterData = async () => {
      try {
        const [setsData, typesData, raritiesData] = await Promise.all([
          getSets(currentLanguage).catch((error) => {
            console.error(
              t("search.errors.setsFailed", "Error loading sets:"),
              error
            );
            return [];
          }),
          getTypes().catch((error) => {
            console.error(
              t("search.errors.typesFailed", "Error loading types:"),
              error
            );
            return [];
          }),
          getRarities().catch((error) => {
            console.error(
              t("search.errors.raritiesFailed", "Error loading rarities:"),
              error
            );
            return [];
          }),
        ]);

        // Deduplicar por id: el desplegable traía sets repetidos (Arceus x2)
        setSets(
          Array.from(
            new Map(
              (setsData || []).map((set: { id: string; name: string }) => [
                set.id,
                { id: set.id, name: set.name },
              ])
            ).values()
          )
        );
        setTypes(typesData || []);
        setRarities(raritiesData || []);
      } catch (error) {
        console.error(
          t("search.errors.filterDataFailed", "Error loading filter data:"),
          error
        );
        toast({
          title: "Error",
          description: t(
            "search.errors.filtersFailed",
            "Could not load filters. Please try again."
          ),
          variant: "destructive",
        });
      }
    };

    loadFilterData();
  }, [toast, currentLanguage]);

  const handleCardClick = (card: PokemonCard) => {
    setSelectedCard(card);
    setIsCardDetailOpen(true);
  };

  const handleAddToCollection = async (card: PokemonCard) => {
    if (!user) {
      toast({
        title: t("common.error"),
        description: t(
          "auth.loginRequiredForCollection",
          "You must be logged in to add cards to your collection."
        ),
        variant: "destructive",
      });
      return;
    }

    // Check if user has any collections
    if (!collections || collections.length === 0) {
      // Create a default collection automatically
      try {
        const { data, error } = await supabase
          .from("collections")
          .insert({
            name: t("collection.defaultName", "My Collection"),
            description: t(
              "collection.defaultDescription",
              "My default Pokémon card collection"
            ),
            user_id: user.id,
            is_default: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select();

        if (error) throw error;

        // Update collections state
        await getCollections();

        // Toast removido - la creación de colección por defecto es transparente
      } catch (error) {
        console.error("Error creating default collection:", error);
        toast({
          title: t("common.error"),
          description: t(
            "collection.errors.createFailed",
            "Failed to create collection"
          ),
          variant: "destructive",
        });
        return;
      }
    }

    // Asegurarse de que la carta tenga la propiedad wishlist_id si viene de la lista de deseos
    const cardWithWishlistId = {
      ...card,
      wishlist_id: (card as any).wishlist_id,
    };
    setSelectedCard(cardWithWishlistId);
    setIsAddToCollectionOpen(true);
    setIsCardDetailOpen(false); // Close the detail modal if it's open
  };

  const handleSaveToCollection = async (cardData: {
    card: PokemonCard;
    collectionId: string;
    quantity: number;
    condition?: string;
    isFoil?: boolean;
    isFirstEdition?: boolean;
    language?: string;
    notes?: string;
  }) => {
    // If subscription is loading, wait a moment before proceeding
    if (isSubscriptionLoading) {
      
      // We'll continue with the operation, assuming the subscription will be loaded by the time we need it
    }

    // Only block if we're sure there's no subscription
    if (!isSubscriptionLoading && !subscription) {
      
      return;
    }

    // Guardar el estado actual de la sección para poder volver a él después de actualizar
    const currentSection = activeSection;

    try {
      // Verificar límites de cartas si es una nueva carta (no actualización)
      if (!user?.id) {
        throw new Error(t("auth.loginRequiredForCollection"));
      }

      const normalizedCardId = normalizeCardId(cardData.card.id);

      // Verificar si la carta existe en la colección
      const { data: existingCard, error: checkError } = await supabase
        .from("collection_cards")
        .select("*")
        .eq("collection_id", cardData.collectionId)
        .eq("card_id", normalizedCardId)
        .maybeSingle();

      if (checkError && checkError.code !== "PGRST116") {
        throw checkError;
      }

      // Si no existe la carta, verificar límites antes de añadirla
      if (!existingCard) {
        const { valid, error: limitError } = await validateResourceLimit(
          "collection_cards",
          user.id,
          cardData.quantity
        );

        if (!valid) {
          setLimitError({
            message: limitError || "",
            type: "cards",
          });
          setIsLimitModalOpen(true);
          return;
        }
      }

      if (existingCard) {
        // Actualizar carta existente
        const { error: updateError } = await supabase
          .from("collection_cards")
          .update({
            quantity: existingCard.quantity + cardData.quantity,
            condition: cardData.condition || existingCard.condition,
            is_foil: cardData.isFoil ?? existingCard.is_foil,
            is_first_edition:
              cardData.isFirstEdition ?? existingCard.is_first_edition,
            notes: cardData.notes || existingCard.notes,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingCard.id);

        if (updateError) throw updateError;
      } else {
        // Insertar nueva carta. language va con reintento sin la
        // columna para no romper antes de aplicar la migración EU.
        const insertRow: Record<string, unknown> = {
          collection_id: cardData.collectionId,
          card_id: normalizedCardId,
          quantity: cardData.quantity,
          condition: cardData.condition,
          is_foil: cardData.isFoil,
          is_first_edition: cardData.isFirstEdition,
          language: cardData.language ?? "en",
          notes: cardData.notes,
          name: cardData.card.name,
          set_name: cardData.card.set?.name,
          image_url:
            cardData.card.images?.small || cardData.card.images?.large,
        };
        let { error: insertError } = await (supabase as any)
          .from("collection_cards")
          .insert(insertRow);
        if (insertError) {
          delete insertRow.language;
          ({ error: insertError } = await (supabase as any)
            .from("collection_cards")
            .insert(insertRow));
        }
        if (insertError) throw insertError;
      }

      // Close the dialog
      setIsAddToCollectionOpen(false);

      // Toast de éxito removido - la acción es visible en la UI

      // Refrescar el estado en el acto: la suscripción realtime puede no
      // entregar el evento y la UI no debe depender de ella para verse al día.
      await getCollections();
      if (selectedCollection) {
        const updatedCollection = await getCollectionWithCards(
          selectedCollection.id
        );
        if (updatedCollection) {
          setSelectedCollection(updatedCollection);
        }
      }

      if (cardData.card.wishlist_id) {
        try {
          const { error: removeError } = await supabase
            .from("wishlist_cards")
            .delete()
            .eq("id", cardData.card.wishlist_id);

          if (removeError) throw removeError;

          setWishlistCards((prev) => {
            const filtered = prev.filter(
              (c) => c.wishlist_id !== cardData.card.wishlist_id
            );

            return filtered;
          });

          // Toast removido - la acción es visible en la UI
        } catch (error) {
          console.error("Error removing card from wishlist:", error);
        }
      }
    } catch (error) {
      console.error("Error saving to collection:", error);
      toast({
        title: "Error",
        description: "No se pudo guardar la carta en la colección.",
        variant: "destructive",
      });
    } finally {
      // Si estábamos en la sección de lista de deseos, volvemos a cargar la lista de deseos
      if (currentSection === "Wishlist") {
        await fetchWishlist();
      }
    }
  };

  const handleCreateCollection = async () => {
    if (!subscription) return;
    if (!user?.id) return;

    try {
      // 1. Obtener el número actual de colecciones
      const { count, error: countError } = await supabase
        .from("collections")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id);

      if (countError) {
        console.error("Error al contar colecciones:", countError);
        throw countError;
      }

      // 2. Obtener el límite máximo de colecciones para el plan
      const currentCount = count || 0;
      const maxCollections =
        PLAN_FEATURES[planType.toUpperCase()]?.maxCollections ||
        0;

      // CREATE COLLECTION DEBUG - planType, maxCollections, currentCount

      // 3. Comparar directamente si el número actual es menor que el límite
      // IMPORTANTE: Si maxCollections es -1, significa ilimitado
      if (maxCollections === -1 || currentCount < maxCollections) {
        // Si no se ha alcanzado el límite o es ilimitado, permitir crear la colección
        setEditingCollection(null);
        setIsCollectionDialogOpen(true);
      } else {
        // Si se ha alcanzado el límite, mostrar error usando traducciones
        const planName = t(`plans.${planType.toLowerCase()}`);
        const resourceTypeText = t("limits.collections");
        const limitText = maxCollections === -1 ? t("common.unlimited", "unlimited") : maxCollections;

        const errorMessage = t("subscription.limitReachedMessage", {
          limit: limitText,
          type: resourceTypeText,
          plan: planName,
        });

        setLimitError({
          message: errorMessage,
          type: "collections",
        });
        setIsLimitModalOpen(true);
      }
    } catch (error) {
      console.error("Error al crear colección:", error);
      toast({
        title: t("common.error"),
        description: t("collection.errors.createFailed"),
        variant: "destructive",
      });
    }
  };

  const handleEditCollection = (collection: Collection) => {
    setEditingCollection(collection);
    setIsCollectionDialogOpen(true);
  };

  const handleSaveCollection = async (collectionData: Partial<Collection>) => {
    try {
      if (collectionData.id) {
        // Si estamos marcando como predeterminada, primero desmarcamos la actual
        if (collectionData.is_default) {
          const { error: updateError } = await supabase
            .from("collections")
            .update({ is_default: false })
            .eq("user_id", user?.id)
            .neq("id", collectionData.id) // No actualizar la colección actual
            .eq("is_default", true);

          if (updateError) throw updateError;
        }

        // Actualizar la colección actual
        const { error } = await supabase
          .from("collections")
          .update({
            name: collectionData.name,
            description: collectionData.description,
            is_default: collectionData.is_default,
            updated_at: new Date().toISOString(),
          })
          .eq("id", collectionData.id);

        if (error) throw error;

        // Usar interpolación directa para asegurarnos de que el nombre se muestre correctamente
        const successMessage = t("collection.saveSuccess").replace(
          "{name}",
          collectionData.name || ""
        );
        toast({
          title: t("collection.updated"),
          description: successMessage,
        });
      } else {
        // Para nueva colección
        if (collectionData.is_default) {
          // Primero desmarcamos cualquier colección predeterminada existente
          const { error: updateError } = await supabase
            .from("collections")
            .update({ is_default: false })
            .eq("user_id", user?.id)
            .eq("is_default", true);

          if (updateError) throw updateError;
        }

        // Crear la nueva colección
        const { data: createdCollection, error } = await supabase
          .from("collections")
          .insert({
            name: collectionData.name,
            description: collectionData.description,
            user_id: user?.id,
            is_default: collectionData.is_default,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (error) throw error;

        // Si veníamos de «añadir a colección» sin predeterminada, la carta
        // que originó el flujo entra en la colección recién creada
        // (antes quedaba fuera, QA 2026-12-31).
        if (pendingQuickAddCard && createdCollection) {
          const cardToAdd = pendingQuickAddCard;
          setPendingQuickAddCard(null);
          await handleSaveToCollection({
            card: cardToAdd,
            collectionId: createdCollection.id,
            quantity: 1,
            condition: "Near Mint",
            isFoil: false,
            isFirstEdition: false,
            notes: "",
          });
        }

        // No need to use interpolation here as we're using a fixed message
        toast({
          title: t("collection.created"),
          description: t("collection.collectionCreated"),
        });
      }

      // Actualizar el estado local
      await getCollections(); // Cambiamos fetchCollections por getCollections

      // Cerrar el diálogo
      setIsCollectionDialogOpen(false);
    } catch (error: any) {
      console.error("Error saving collection:", error);
      toast({
        title: t("common.error"),
        description: t("collection.errors.saveFailed"),
        variant: "destructive",
      });
    }
  };

  const handleDeleteCollection = async (collectionId: string) => {
    const collection = collections.find((c) => c.id === collectionId);
    if (!collection) return;

    setDeleteConfirmationState({
      isOpen: true,
      collectionId,
      collectionName: collection.name,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmationState.collectionId) return;

    try {
      const { error: cardsError } = await supabase
        .from("collection_cards")
        .delete()
        .eq("collection_id", deleteConfirmationState.collectionId);

      if (cardsError) throw cardsError;

      const { error } = await supabase
        .from("collections")
        .delete()
        .eq("id", deleteConfirmationState.collectionId);

      if (error) throw error;

      setCollections((prevCollections) =>
        prevCollections.filter(
          (collection) => collection.id !== deleteConfirmationState.collectionId
        )
      );

      if (selectedCollection?.id === deleteConfirmationState.collectionId) {
        setSelectedCollection(null);
      }

      toast({
        title: t("collection.deleted"),
        description: t("collection.deleteSuccess"),
      });
    } catch (error) {
      console.error("Error deleting collection:", error);
      toast({
        title: t("common.error"),
        description: t("collection.errors.deleteFailed"),
        variant: "destructive",
      });
    } finally {
      setDeleteConfirmationState((prev) => ({ ...prev, isOpen: false }));
    }
  };

  const handleRemoveCard = async (cardId: string) => {
    if (!selectedCollection) return;

    try {
      const { error } = await supabase
        .from("collection_cards")
        .delete()
        .eq("id", cardId)
        .eq("collection_id", selectedCollection.id);

      if (error) throw error;

      setCollections((prevCollections) =>
        prevCollections.map((collection) => {
          if (collection.id === selectedCollection.id) {
            return {
              ...collection,
              cards: collection.cards.filter((card) => card.id !== cardId),
            };
          }
          return collection;
        })
      );

      setSelectedCollection((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          cards: prev.cards.filter((card) => card.id !== cardId),
        };
      });

      toast({
        title: t("card.removed"),
        description: t("card.removeSuccess"),
      });
    } catch (error) {
      console.error("Error removing card:", error);
      toast({
        title: t("common.error"),
        description: t("wishlist.errors.removeFailed"),
        variant: "destructive",
      });
    }
  };

  const handleUpdateCard = async (cardData: {
    id: string;
    quantity: number;
    condition?: string;
    is_foil?: boolean;
    is_first_edition?: boolean;
    language?: string;
    notes?: string;
  }) => {
    if (!selectedCollection) {
      throw new Error(t("collection.errors.noSelectedCollection"));
    }

    try {
      const updateData: Record<string, unknown> = {
        quantity: cardData.quantity,
        condition: cardData.condition,
        is_foil: cardData.is_foil,
        is_first_edition: cardData.is_first_edition,
        language: cardData.language ?? "en",
        notes: cardData.notes,
        updated_at: new Date().toISOString(),
      };

      // Actualizar en un solo paso; si la columna language aún no
      // existe (migración EU sin aplicar), reintentar sin ella.
      let { data: updatedCard, error: updateError } = await (supabase as any)
        .from("collection_cards")
        .update(updateData)
        .eq("id", cardData.id)
        .select("*")
        .single();
      if (updateError && updateError.code !== "PGRST116") {
        delete updateData.language;
        ({ data: updatedCard, error: updateError } = await (supabase as any)
          .from("collection_cards")
          .update(updateData)
          .eq("id", cardData.id)
          .select("*")
          .single());
      }

      if (updateError) {
        if (updateError.code === "PGRST116") {
          // La carta no existe
          throw new Error("La carta no existe o ha sido eliminada");
        }
        throw updateError;
      }

      // Si la actualización fue exitosa pero no tenemos los datos, al menos actualizamos los campos básicos
      if (!updatedCard) {
        // Actualizar el estado local con los datos que tenemos
        setCollections((prevCollections) =>
          prevCollections.map((collection) => {
            if (collection.id === selectedCollection.id) {
              return {
                ...collection,
                cards: collection.cards.map((card) =>
                  card.id === cardData.id ? { ...card, ...updateData } : card
                ),
              };
            }
            return collection;
          })
        );

        if (selectedCollection) {
          setSelectedCollection((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              cards: prev.cards.map((card) =>
                card.id === cardData.id ? { ...card, ...updateData } : card
              ),
            };
          });
        }

        toast({
          title: t("card.updated"),
          description: t("card.updateSuccess"),
        });

        return { ...cardData, ...updateData };
      }

      // Si tenemos los datos completos, actualizamos con toda la información
      const cardDetails = await getCardById(updatedCard.card_id);
      const completeUpdatedCard = cardDetails
        ? {
            ...cardDetails,
            id: updatedCard.id,
            collection_id: updatedCard.collection_id,
            card_id: updatedCard.card_id,
            quantity: updatedCard.quantity,
            condition: updatedCard.condition,
            is_foil: updatedCard.is_foil,
            is_first_edition: updatedCard.is_first_edition,
            notes: updatedCard.notes,
            created_at: (updatedCard as any).created_at,
            updated_at: (updatedCard as any).updated_at,
          } as CollectionCard
        : { ...updatedCard } as CollectionCard;

      // Actualizar el estado local
      setCollections((prevCollections) =>
        prevCollections.map((collection) => {
          if (collection.id === selectedCollection.id) {
            return {
              ...collection,
              cards: collection.cards.map((card) =>
                card.id === cardData.id ? completeUpdatedCard : card
              ),
            } as Collection;
          }
          return collection;
        })
      );

      if (selectedCollection) {
        setSelectedCollection((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            cards: prev.cards.map((card) =>
              card.id === cardData.id ? completeUpdatedCard : card
            ) as CollectionCard[],
          };
        });
      }

      toast({
        title: t("card.updated"),
        description: t("card.updateSuccess"),
      });

      return completeUpdatedCard;
    } catch (error) {
      console.error("Error updating card:", error);
      toast({
        title: t("common.error"),
        description: t("card.errors.updateFailed"),
        variant: "destructive",
      });
      throw error;
    }
  };

  const handleQuickAddToCollection = async (card: PokemonCard) => {
    // Encontrar la colección por defecto
    const defaultCollection = collections.find((c) => c.is_default);

    if (!defaultCollection) {
      setPendingQuickAddCard(card);
      setIsNoDefaultCollectionDialogOpen(true);
      return;
    }

    try {
      // handleSaveToCollection already handles everything including:
      // - Adding the card to the collection
      // - Removing from wishlist if needed
      // - Showing toast notifications
      // - Updating the collections state
      await handleSaveToCollection({
        card,
        collectionId: defaultCollection.id,
        quantity: 1,
        condition: "Near Mint",
        isFoil: false,
        isFirstEdition: false,
        notes: "",
      });

      // No need for additional toast or wishlist operations here
      // as they are already handled in handleSaveToCollection
    } catch (error) {
      console.error(
        t("collection.errors.addFailed", "Error adding card to collection:"),
        error
      );
      toast({
        title: t("common.error"),
        description: t("collection.errors.loadFailed"),
        variant: "destructive",
      });
    }
  };

  const handleSetDefaultCollection = async (collection: Collection) => {
    try {
      // Primero actualizamos la colección actual como predeterminada
      await handleSaveCollection({
        id: collection.id,
        name: collection.name,
        description: collection.description,
        is_default: true, // Cambiado de isDefault a is_default para que coincida con el tipo Collection
      });

      // Si hay una carta pendiente, la añadimos a esta colección por id:
      // handleQuickAddToCollection leería `collections` aún sin actualizar.
      if (pendingQuickAddCard) {
        await handleSaveToCollection({
          card: pendingQuickAddCard,
          collectionId: collection.id,
          quantity: 1,
          condition: "Near Mint",
          isFoil: false,
          isFirstEdition: false,
          notes: "",
        });
      }

      setIsNoDefaultCollectionDialogOpen(false);
      setPendingQuickAddCard(null);
    } catch (error) {
      console.error("Error al establecer colección predeterminada:", error);
      toast({
        title: t("common.error"),
        description: t("collection.errors.setDefaultFailed"),
        variant: "destructive",
      });
    }
  };

  const handleCreateNewFromNoDefault = () => {
    setIsNoDefaultCollectionDialogOpen(false);
    // Abrimos el diálogo de creación de colección pero sin marcar la opción de colección por defecto
    // El usuario tendrá que marcar manualmente la opción si quiere que sea la colección por defecto
    setIsCollectionDialogOpen(true);
  };

  // Función eliminada: calculateRange

  // Configurar suscripciones en tiempo real
  useEffect(() => {
    if (!user) return;

    let collectionsChannel: RealtimeChannel;
    let cardsChannel: RealtimeChannel;
    let updateTimeoutId: NodeJS.Timeout | null = null;

    const setupSubscriptions = () => {
      // Suscripción para cambios en las colecciones
      collectionsChannel = supabase
        .channel("collections-changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "collections",
            filter: `user_id=eq.${user.id}`,
          },
          async () => {
            await getCollections(); // Actualizar todas las colecciones
          }
        )
        .subscribe();

      // Suscripción para cambios en las cartas de la colección
      cardsChannel = supabase
        .channel("collection-cards-changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "collection_cards",
          },
          async () => {
            // Debounce the collection update to prevent multiple calls
            if (updateTimeoutId) {
              clearTimeout(updateTimeoutId);
            }

            updateTimeoutId = setTimeout(async () => {
              await getCollections(); // Actualizar todas las colecciones

              // Si hay una colección seleccionada, actualizar sus cartas
              if (selectedCollection) {
                const updatedCollection = await getCollectionWithCards(
                  selectedCollection.id
                );
                if (updatedCollection) {
                  setSelectedCollection(updatedCollection);
                }
              }
            }, 300); // Add a small delay to debounce multiple rapid updates
          }
        )
        .subscribe();
    };

    setupSubscriptions();

    // Cleanup function
    return () => {
      if (updateTimeoutId) clearTimeout(updateTimeoutId);
      if (collectionsChannel) collectionsChannel.unsubscribe();
      if (cardsChannel) cardsChannel.unsubscribe();
    };
  }, [user, selectedCollection]);

  // Añadir función auxiliar para obtener una colección con sus cartas
  const getCollectionWithCards = async (collectionId: string) => {
    try {
      const { data: collectionData, error: collectionError } = await supabase
        .from("collections")
        .select("*")
        .eq("id", collectionId)
        .single();

      if (collectionError) {
        if (collectionError.code === "PGRST116") {
          // La colección no existe
          return null;
        }
        throw collectionError;
      }
      if (!collectionData) return null;

      const cards = await getCollectionCards(collectionId);
      return {
        ...collectionData,
        cards: cards || [],
      };
    } catch (error) {
      console.error("Error fetching collection with cards:", error);
      return null;
    }
  };

  // Asegurarnos de que fetchWishlist se llama cuando se cambia a la pestaña de Lista de Deseos
  useEffect(() => {
    if (activeSection === "Wishlist" && user) {
      fetchWishlist();
    }
  }, [activeSection, user, fetchWishlist]);

  const handleRemoveFromWishlist = async (card: PokemonCard) => {
    try {
      if (!card.wishlist_id) {
        throw new Error(
          t("wishlist.errors.idNotFound", "Wishlist ID not found")
        );
      }

      const { error } = await supabase
        .from("wishlist_cards")
        .delete()
        .eq("id", card.wishlist_id);

      if (error) throw error;

      setWishlistCards((prev) =>
        prev.filter((c) => c.wishlist_id !== card.wishlist_id)
      );

      toast({
        title: t("wishlist.cardRemoved"),
        description: t("wishlist.removeSuccess"),
      });
    } catch (error) {
      console.error("Error removing from wishlist:", error);
      toast({
        title: t("common.error"),
        description: t("wishlist.errors.removeFailed"),
        variant: "destructive",
      });
    }
  };

  const handleSearch = useCallback(
    async (params: PokemonCardSearchParams) => {
      console.log("🔍 Iniciando búsqueda con parámetros:", params);
      const seq = ++searchSeqRef.current;
      setHasSearched(true);
      setSearchError(false);
      setIsSearching(true);
      try {
        const response = await searchCards({
          ...params,
          page: params.page || 1,
          pageSize: params.pageSize || 20,
        });
        if (seq !== searchSeqRef.current) return; // respuesta obsoleta
        console.log("✅ Respuesta de búsqueda recibida:", response);
        console.log("📊 Datos de cartas:", response.data);
        console.log("📈 Total count:", response.totalCount);
        
        setSearchResults(response.data);
        setTotalCount(response.totalCount);
        setCurrentPage(params.page || 1);
        
        // Exponer estado para debugging
        (window as any).searchResults = response.data;
        (window as any).totalCount = response.totalCount;
        (window as any).isSearching = false;
        
      } catch (error) {
        if (seq !== searchSeqRef.current) return;
        // Error visible con reintento, no cero falso «No cards found».
        setSearchError(true);
        setSearchResults([]);
        setTotalCount(0);
        console.error("❌ Error searching cards:", error);
        (window as any).searchError = error;
        toast({
          title: t("common.error"),
          description: t("search.errors.loadFailed"),
          variant: "destructive",
        });
      } finally {
        if (seq === searchSeqRef.current) {
          setIsSearching(false);
          (window as any).isSearching = false;
        }
      }
    },
    [toast, t]
  );

  const handleSearchParamsChange = useCallback(
    (newParams: Partial<PokemonCardSearchParams>) => {
      // Invalidar cualquier respuesta en vuelo: al cambiar filtros, la
      // búsqueda anterior ya no debe pintar aunque llegue durante el debounce.
      searchSeqRef.current++;
      const updatedParams: any = {
        ...searchParamsRef.current,
        ...newParams,
      };
      // Sin q heredado: el q construido en una búsqueda anterior quedaba
      // en el estado y pisaba el nombre/set nuevos (resultado obsoleto de
      // Pikachu al buscar Charmander, QA ronda 3). Solo vale el q que
      // traiga este cambio (botón Buscar de SearchFilters).
      if (!("q" in newParams)) {
        delete updatedParams.q;
      }
      searchParamsRef.current = updatedParams;
      setSearchParams(updatedParams);

      // Cancelar siempre el debounce pendiente: si el usuario pulsa Buscar
      // (o cambia de página) justo tras tocar un filtro, el debounce viejo
      // disparaba después una búsqueda automática que pisaba el resultado
      // del botón, a veces con cero falso (QA ronda 4).
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = null;
      }

      if ("page" in newParams) {
        // Botón Buscar / paginación: búsqueda inmediata con estado completo.
        handleSearch(updatedParams);
      } else {
        // Cambio de filtro: debounce con la foto completa y consistente de
        // los filtros (nombre+set ya sincronizados en el ref).
        const paramsWithResetPage = { ...updatedParams, page: 1 };
        searchTimeoutRef.current = setTimeout(() => {
          handleSearch(paramsWithResetPage);
        }, 500);
      }
    },
    [handleSearch]
  );

  const renderSearchContent = () => (
    <>
      <SearchFilters
        sets={sets}
        types={types}
        rarities={rarities}
        searchParams={searchParams}
        onSearchParamsChange={handleSearchParamsChange}
        onSearch={handleSearch}
        isLoading={isSearching}
        totalCount={totalCount}
        currentPage={currentPage}
        pageSize={searchParams.pageSize}
      >
        {searchError && !isSearching ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-gray-600">
              {t(
                "search.errors.loadFailed",
                "No se pudieron cargar los resultados de la búsqueda"
              )}
            </p>
            <button
              type="button"
              className="underline"
              onClick={() => handleSearch(searchParams as any)}
            >
              {t("common.retry", "Reintentar")}
            </button>
          </div>
        ) : (
        <CardGrid
          cards={searchResults}
          emptyMessage={
            hasSearched
              ? undefined
              : t(
                  "search.initialHint",
                  "Escribe un nombre o ajusta los filtros y pulsa Buscar Cartas para empezar."
                )
          }
          onCardClick={handleCardClick}
          onQuickAdd={handleQuickAddToCollection}
          onAddToWishlist={handleAddToWishlist}
          hasPriceAlerts={PLAN_FEATURES[planType].hasPriceAlerts}
        />
        )}
      </SearchFilters>
    </>
  );

  const renderWishlistContent = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-bold">{t("wishlist.title")}</h2>
      </div>
      <EuToolsPanel
        collections={collections}
        wishlistCards={wishlistCards}
        userId={user?.id}
        onImported={() => {
          getCollections();
          fetchWishlist();
        }}
      />
      <WishlistGrid
        cards={wishlistCards}
        onCardClick={(card) => {
          setSelectedCard(card);
          setIsCardDetailOpen(true);
        }}
        onQuickAdd={handleQuickAddToCollection}
        onRemove={handleRemoveFromWishlist}
        isLoading={isWishlistLoading}
        onSectionChange={(section: string) => {
          setActiveSection(section);
        }}
        hasPriceAlerts={PLAN_FEATURES[planType].hasPriceAlerts}
      />
    </div>
  );

  const renderAccountContent = () => {
    return <AccountSection onSectionChange={setActiveSection} />;
  };

  const renderSetCompletionContent = () => {
    if (!PLAN_FEATURES[planType].hasSetCompletion) {
      return (
        <div className="text-center py-16 space-y-4">
          <h2 className="text-2xl font-bold">
            {t("setCompletion.upsellTitle")}
          </h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            {t("setCompletion.upsellDescription")}
          </p>
          <Button onClick={() => setActiveSection("Pricing")}>
            {t("setCompletion.upsellCta")}
          </Button>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <h2 className="text-3xl font-bold">{t("setCompletion.title")}</h2>
        <SetCompletionPanel
          collections={collections}
          hasPriceAlerts={PLAN_FEATURES[planType].hasPriceAlerts}
        />
      </div>
    );
  };

  const renderPortfolioValueContent = () => {
    if (!PLAN_FEATURES[planType].hasPortfolioValue) {
      return (
        <div className="text-center py-16 space-y-4">
          <h2 className="text-2xl font-bold">
            {t("portfolioValue.upsellTitle")}
          </h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            {t("portfolioValue.upsellDescription")}
          </p>
          <Button onClick={() => setActiveSection("Pricing")}>
            {t("portfolioValue.upsellCta")}
          </Button>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <h2 className="text-3xl font-bold">{t("portfolioValue.title")}</h2>
        <PortfolioValuePanel collections={collections} />
      </div>
    );
  };

  const renderPriceAlertsContent = () => {
    if (!PLAN_FEATURES[planType].hasPriceAlerts) {
      return (
        <div className="text-center py-16 space-y-4">
          <h2 className="text-2xl font-bold">
            {t("priceAlerts.upsellTitle")}
          </h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            {t("priceAlerts.upsellDescription")}
          </p>
          <Button onClick={() => setActiveSection("Pricing")}>
            {t("priceAlerts.upsellCta")}
          </Button>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <h2 className="text-3xl font-bold">{t("priceAlerts.title")}</h2>
        <PriceAlertsPanel />
      </div>
    );
  };

  const renderCollectionContent = () => {
    if (selectedCollection) {
      return (
        <CollectionDetail
          collection={selectedCollection}
          onBack={() => setSelectedCollection(null)}
          onEdit={handleEditCollection}
          onRemove={handleRemoveCard}
          onCardClick={(card) => {
            // Convertir CollectionCard a PokemonCard para setSelectedCard
            setSelectedCard(card as unknown as PokemonCard);
            setIsCardDetailOpen(true);
          }}
          onSectionChange={setActiveSection}
        />
      );
    }

    return (
      <>
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-3xl font-bold">
            {t("collection.myCollections")}
          </h2>
        </div>

        <EuToolsPanel
          collections={collections}
          wishlistCards={wishlistCards}
          userId={user?.id}
          onImported={() => {
            getCollections();
            fetchWishlist();
          }}
        />

        <CollectionList
          collections={collections}
          selectedCollection={selectedCollection}
          onCollectionSelect={setSelectedCollection}
          onCreateCollection={handleCreateCollection}
          onEditCollection={handleEditCollection}
          onDeleteCollection={handleDeleteCollection}
          isLoading={isCollectionLoading}
        />
      </>
    );
  };

  // Efecto para cargar la lista de deseos cuando se cambia a la sección Wishlist
  useEffect(() => {
    if (activeSection === "Wishlist") {
      fetchWishlist();
    }
  }, [activeSection, fetchWishlist]);

  const renderSection = () => {
    switch (activeSection) {
      case "My Collection":
        return renderCollectionContent();
      case "Search Cards":
        return renderSearchContent();
      case "Wishlist":
        return renderWishlistContent();
      case "Account":
        return renderAccountContent();
      case "Set Completion":
        return renderSetCompletionContent();
      case "Portfolio Value":
        return renderPortfolioValueContent();
      case "Price Alerts":
        return renderPriceAlertsContent();

      case "Pricing":
        return <PricingPage />;
      default:
        return renderSearchContent();
    }
  };

  // Función eliminada: handleUpgradePlan

  // planType is already defined above - removed duplicate definition

  return (
    <>
      <div className="min-h-screen bg-background flex flex-col">
        <MainHeader showNavigation={false} />
        <div className="flex-1 flex w-full max-w-screen-xl mx-auto bg-gradient-to-b from-yellow-50 to-red-50">
          {/* Sidebar solo visible en desktop */}
          <Sidebar
            items={defaultNavItems}
            activeItem={activeSection}
            onItemClick={setActiveSection}
          />

          <main className="flex-1 min-h-0">
            <div className="container mx-auto p-6">{renderSection()}</div>
          </main>
        </div>
        <Footer />
      </div>
      {/* Dialogs */}
      <CardDetail
        card={selectedCard}
        isOpen={isCardDetailOpen}
        onClose={() => setIsCardDetailOpen(false)}
        onAddToCollection={handleAddToCollection}
        onAddToWishlist={handleAddToWishlist}
        onRemoveFromWishlist={(card) => {
          if (card) {
            handleRemoveFromWishlist(card);
          }
        }}
        onUpdate={handleUpdateCard}
        onRemove={handleRemoveCard}
        mode={
          activeSection === "My Collection"
            ? "collection"
            : activeSection === "Wishlist"
            ? "wishlist"
            : "search"
        }
        userPlan={planType.toLowerCase()}
      />
      <AddToCollectionDialog
        card={selectedCard}
        collections={collections}
        isOpen={isAddToCollectionOpen}
        onClose={() => setIsAddToCollectionOpen(false)}
        onAddToCollection={handleSaveToCollection}
      />
      {/* Pasamos las colecciones existentes para que el usuario pueda decidir si quiere crear una colección por defecto */}
      <CollectionDialog
        collection={editingCollection}
        isOpen={isCollectionDialogOpen}
        onClose={() => setIsCollectionDialogOpen(false)}
        onSave={handleSaveCollection}
        collections={collections}
      />
      <OnboardingModal
        isOpen={showOnboarding}
        onClose={() => {
          setShowOnboarding(false);
          // El OnboardingModal ya actualiza la base de datos cuando se cierra
        }}
      />
      <DeleteConfirmationDialog
        isOpen={deleteConfirmationState.isOpen}
        onClose={() =>
          setDeleteConfirmationState((prev) => ({ ...prev, isOpen: false }))
        }
        onConfirm={handleConfirmDelete}
        title={t("collection.delete")}
        description={`${t("collection.confirmDelete")} "${
          deleteConfirmationState.collectionName
        }" ${t("collection.deleteWarning")}`}
      />
      <NoDefaultCollectionDialog
        isOpen={isNoDefaultCollectionDialogOpen}
        onClose={() => {
          setIsNoDefaultCollectionDialogOpen(false);
          setPendingQuickAddCard(null);
        }}
        onCreateNew={handleCreateNewFromNoDefault}
        onSetDefault={handleSetDefaultCollection}
        existingCollections={collections.filter((c) => !c.is_default)}
      />
      {!isLoading && (
        <PlanChangeDialog
          isOpen={isPlanDialogOpen}
          onClose={() => setIsPlanDialogOpen(false)}
          currentPlan={planType}
        />
      )}
      <SubscriptionLimitModal
        isOpen={isLimitModalOpen}
        onClose={() => setIsLimitModalOpen(false)}
        limitType={
          limitError.type as "cards" | "collections" | "wishlist" | null
        }
        currentPlan={planType}
        errorMessage={limitError.message}
        onViewPlans={() => setActiveSection("Pricing")}
      />
      <NoActiveSubscriptionModal
        isOpen={isNoSubscriptionModalOpen}
        onClose={() => setIsNoSubscriptionModalOpen(false)}
        onViewPlans={() => {
          setIsNoSubscriptionModalOpen(false);
          setActiveSection("Pricing");
        }}
        action={lastAttemptedAction}
      />
    </>
  );
}
