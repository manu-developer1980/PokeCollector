import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../supabase/auth";
import SearchFilters from "../components/features/pokemon/SearchFilters";
import CardGrid from "../components/features/pokemon/CardGrid";
import CardDetail from "../components/features/pokemon/CardDetail";
import AuthDialog from "../components/features/auth/AuthDialog";
import { PokemonCard, PokemonCardSearchParams } from "@/types/pokemon";
import { searchCards, getSets, getTypes, getRarities } from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";
import LoadingSpinner from "@/components/ui/LoaderSpinner";
import { supabase } from "../../supabase/supabase";
import { normalizeCardId } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { useLocalization } from "@/hooks/useLocalization";
import { errorHandler } from "@/lib/error-handler";

export default function SearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { currentLanguage } = useLocalization();

  useEffect(() => {
    if (user) {
      // Solo especificamos la sección de búsqueda si realmente queremos ir a ella
      navigate("/dashboard");
    }
  }, [user, navigate]);

  // Si el usuario está autenticado, no renderizamos nada mientras se realiza la redirección
  if (user) return null;

  const { toast } = useToast();
  // Altas en deseos en curso: el doble clic duplicaba filas (QA 2026-12-31)
  const wishlistInFlightRef = useRef<Set<string>>(new Set());
  // Solo la última búsqueda pinta; una respuesta lenta anterior pisaba a la
  // nueva (carrera QA ronda 3, igual que en el dashboard).
  const searchSeqRef = useRef(0);
  const [searchResults, setSearchResults] = useState<PokemonCard[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [lastSearchParams, setLastSearchParams] =
    useState<PokemonCardSearchParams | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(20);
  const [selectedCard, setSelectedCard] = useState<PokemonCard | null>(null);
  const [isCardDetailOpen, setIsCardDetailOpen] = useState(false);
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState<{
    type: "collection" | "wishlist";
    card: PokemonCard | null;
  }>({ type: "collection", card: null });

  const [sets, setSets] = useState<{ id: string; name: string }[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [rarities, setRarities] = useState<string[]>([]);

  // Cargar los datos de filtros al montar el componente
  useEffect(() => {
    const loadFilterData = async () => {
      try {
        const [setsData, typesData, raritiesData] = await Promise.all([
          getSets(currentLanguage).catch(() => []),
          getTypes().catch(() => []),
          getRarities().catch(() => []),
        ]);

        setSets(setsData?.map((set: any) => ({ id: set.id, name: set.name })) || []);
        setTypes(typesData || []);
        setRarities(raritiesData || []);
      } catch (error) {
        errorHandler.handleError(error, "loadFilterData", toast, t);
      }
    };

    loadFilterData();
  }, [currentLanguage]);

  const handleSearch = async (params: PokemonCardSearchParams) => {
    const seq = ++searchSeqRef.current;
    setIsSearching(true);
    setHasSearched(true);
    setSearchError(false);
    setLastSearchParams(params);
    try {
      const response = await searchCards({
        ...params,
        page: params.page || 1,
        pageSize: params.pageSize || 20,
      });
      if (seq !== searchSeqRef.current) return; // respuesta obsoleta
      setSearchResults(response.data);
      setTotalCount(response.totalCount);
      setCurrentPage(params.page || 1);
    } catch (error) {
      if (seq !== searchSeqRef.current) return;
      // searchCards ya no disfraza el error como 0 resultados: mostrar
      // estado de error con reintento, distinto de «sin cartas».
      setSearchError(true);
      setSearchResults([]);
      setTotalCount(0);
      errorHandler.handleError(error, "handleSearch", toast, t);
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearching(false);
      }
    }
  };

  const handleAddToCollection = async (card: PokemonCard) => {
    if (!user) {
      setLastAction({ type: "collection", card });
      setIsAuthDialogOpen(true);
      toast({
        title: t("auth.login"),
        description: t("auth.dialog.description"),
      });
      return;
    }

    try {
      // Obtener la colección por defecto del usuario
      const { data: defaultCollections, error: collectionsError } =
        await supabase
          .from("collections")
          .select("*")
          .eq("user_id", user.id)
          .eq("is_default", true)
          .limit(1);

      if (collectionsError) throw collectionsError;

      // Verificar si existe una colección por defecto
      if (!defaultCollections || defaultCollections.length === 0) {
        toast({
          title: t("collection.noDefaultCollection"),
          description: t("collection.pleaseCreateDefault"),
          variant: "destructive",
        });
        return;
      }

      const defaultCollection = defaultCollections[0];
      const normalizedCardId = normalizeCardId(card.id);

      // Verificar si la carta ya existe en la colección
      const { data: existingCards, error: checkError } = await supabase
        .from("collection_cards")
        .select("id, quantity")
        .eq("collection_id", defaultCollection.id)
        .eq("card_id", normalizedCardId);

      if (checkError) throw checkError;

      if (existingCards && existingCards.length > 0) {
        // Si la carta ya existe, incrementar la cantidad
        const existingCard = existingCards[0];
        const { error: updateError } = await supabase
          .from("collection_cards")
          .update({
            quantity: existingCard.quantity + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingCard.id);

        if (updateError) throw updateError;
      } else {
        // Si la carta no existe, añadirla a la colección
        const { error: insertError } = await supabase
          .from("collection_cards")
          .insert({
            collection_id: defaultCollection.id,
            card_id: normalizedCardId,
            quantity: 1,
            condition: "Near Mint",
            is_foil: false,
            is_first_edition: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

        if (insertError) throw insertError;
      }

      // Toast removido - la acción es visible en la UI
    } catch (error) {
      errorHandler.handleError(error, "handleAddToCollection", toast, t);
    }
  };

  const handleAddToWishlist = async (card: PokemonCard) => {
    if (!user) {
      setLastAction({ type: "wishlist", card });
      setIsAuthDialogOpen(true);
      return;
    }

    if (wishlistInFlightRef.current.has(card.id)) return;
    wishlistInFlightRef.current.add(card.id);
    try {
      const normalizedCardId = normalizeCardId(card.id);

      const { data: existingCard } = await (supabase as any)
        .from("wishlist_cards")
        .select("id")
        .eq("user_id", user.id)
        .eq("card_id", normalizedCardId)
        .maybeSingle();

      if (existingCard) {
        toast({
          title: t("wishlist.cardAlreadyExists"),
          description: t("wishlist.cardAlreadyExistsDescription"),
        });
        return;
      }

      const wishlistRow = {
        user_id: user.id,
        card_id: normalizedCardId,
        date_added: new Date().toISOString(),
      };
      // Snapshot si la migración está aplicada; si no, insert sin él.
      let { error } = await supabase.from("wishlist_cards").insert({
        ...wishlistRow,
        name: card.name,
        set_name: card.set?.name,
        image_url: card.images?.small || card.images?.large,
      } as any);
      if (error) {
        ({ error } = await supabase
          .from("wishlist_cards")
          .insert(wishlistRow));
      }
      if (error) throw error;

      // Toast removido - la acción es visible en la UI
    } catch (error) {
      errorHandler.handleError(error, "handleAddToWishlist", toast, t);
    } finally {
      wishlistInFlightRef.current.delete(card.id);
    }
  };

  const handleAuthDialogClose = () => {
    setIsAuthDialogOpen(false);
    setLastAction({ type: "collection", card: null });
  };

  return (
    <div className="w-full bg-white">
      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 md:py-14 lg:px-8">
        <div className="mb-8 max-w-3xl">
          <h1 className="mb-2 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl">{t("search.title")}</h1>
          <p className="text-lg leading-relaxed text-slate-700">
            {t(
              "search.description",
              "Busca entre miles de cartas y encuentra las que necesitas para tu colección"
            )}
          </p>
        </div>

        <div className="space-y-6">
          <SearchFilters
            sets={sets}
            types={types}
            rarities={rarities}
            onSearch={handleSearch}
            totalCount={totalCount}
            currentPage={currentPage}
            pageSize={pageSize}
            onAddToCollection={handleAddToCollection}
            onAddToWishlist={handleAddToWishlist}
          >
            {isSearching ? (
              <div className="flex items-center justify-center py-20" role="status" aria-live="polite">
                <LoadingSpinner />
              </div>
            ) : searchError ? (
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-red-200 bg-red-50 px-6 py-16 text-center" role="alert">
                <p className="font-medium text-red-900">
                  {t(
                    "search.errors.loadFailed",
                    "No se pudieron cargar los resultados de la búsqueda"
                  )}
                </p>
                {lastSearchParams && (
                  <button
                    type="button"
                    className="rounded-md bg-blue-950 px-5 py-2.5 font-semibold text-white hover:bg-blue-900"
                    onClick={() => handleSearch(lastSearchParams)}
                  >
                    {t("common.retry", "Reintentar")}
                  </button>
                )}
              </div>
            ) : !hasSearched ? (
              <div className="flex items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
                <p className="max-w-xl leading-relaxed text-slate-700">
                  {t(
                    "search.initialHint",
                    "Escribe un nombre o ajusta los filtros y pulsa Buscar Cartas para empezar."
                  )}
                </p>
              </div>
            ) : (
              <CardGrid
                cards={searchResults}
                onCardClick={(card) => {
                  setSelectedCard(card);
                  setIsCardDetailOpen(true);
                }}
                onAddToCollection={handleAddToCollection}
                onAddToWishlist={handleAddToWishlist}
                onQuickAdd={handleAddToCollection}
                actions="search"
              />
            )}
          </SearchFilters>
        </div>
      </div>

      <CardDetail
        card={selectedCard}
        isOpen={isCardDetailOpen}
        onClose={() => setIsCardDetailOpen(false)}
        onAddToCollection={handleAddToCollection}
        onAddToWishlist={handleAddToWishlist}
        mode="search"
      />

      <AuthDialog
        isOpen={isAuthDialogOpen}
        onClose={handleAuthDialogClose}
      />
    </div>
  );
}
