import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { JSX } from "react";
import { useDispatch } from "react-redux";
import { BounceLoader } from "react-spinners";
import { v4 as uuidv4 } from "uuid";

import { DEMO_USER } from "../../constants";
import {
  PERSONAL_MODE,
  PERSONAL_USERNAME,
  PUBLIC_PIN_REPOSITORIES,
} from "../../personal";
import {
  useIsAuthenticated,
  usePrivateAccess,
  useUserId,
} from "../../redux/selectors/userSelectors";
import { login } from "../../redux/slices/user";
import { LinkExternal } from "../../shared/LinkExternal";
import { authenticate } from "../api/user";
import { DEFAULT_OPTION as LANGUAGES_DEFAULT_LAYOUT } from "../components/Home/LanguagesLayoutSection";
import { DEFAULT_OPTION as WAKATIME_DEFAULT_LAYOUT } from "../components/Home/WakatimeLayoutSection";
import { CATEGORY_BY_CARD_TYPE, CardType } from "../models/CardType";
import { STAGE_LABELS } from "../models/Stage";
import type { StageIndex } from "../models/Stage";
import { getCardThemeDefault } from "../models/cardThemeDefault";
import { useIsDarkTheme } from "../useIsDarkTheme";

import { buildCardUrl } from "./buildCardUrl";
import { getDefaultCardOptions } from "./cardOptions";
import type { CardOptions } from "./cardOptions";
import { CustomizeStage } from "./stages/Customize";
import { DisplayStage } from "./stages/Display";
import { LoginStage } from "./stages/Login/Login";
import { SelectCardStage } from "./stages/SelectCard";
import { ThemeStage } from "./stages/Theme";
import { useCardDescriptor } from "./useCardDescriptor";

interface HomeScreenProps {
  stage: StageIndex;
  setStage: (stageIndex: StageIndex) => void;
}

export function HomeScreen({ stage, setStage }: HomeScreenProps): JSX.Element {
  const [isLoading, setIsLoading] = useState(false);

  const upstreamUserId = useUserId(DEMO_USER);
  const userId = PERSONAL_MODE ? PERSONAL_USERNAME : upstreamUserId;
  const privateAccess = usePrivateAccess();
  const isAuthenticated = useIsAuthenticated();

  const dispatch = useDispatch();

  const [selectedCard, setSelectedCard] = useState<CardType>(CardType.STATS);

  // for stages two and three
  const [cardOptions, setCardOptions] = useState(() =>
    getDefaultCardOptions(
      userId,
      selectedCard,
      PERSONAL_MODE ? PUBLIC_PIN_REPOSITORIES[0] : undefined,
    ),
  );

  const setCardOption = useCallback<
    <K extends keyof CardOptions>(key: K, value: CardOptions[K]) => void
  >((key, value) => {
    setCardOptions((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Reset the selected user to the resolved account id when it changes,
  // adjusting state during render rather than in an effect:
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [prevUserId, setPrevUserId] = useState(userId);
  if (userId !== prevUserId) {
    setPrevUserId(userId);
    setCardOptions((prev) => ({ ...prev, selectedUserId: userId }));
  }

  const isDark = useIsDarkTheme();
  const cardCategory = CATEGORY_BY_CARD_TYPE[selectedCard];
  const [theme, setTheme] = useState(() =>
    getCardThemeDefault(isDark, cardCategory),
  );

  const handleCardTypeChange = (cardType: CardType) => {
    if (cardType === CardType.TOP_LANGS) {
      setCardOptions((prev) => ({
        ...prev,
        langsCount: 4,
        selectedWakatimeLayout: WAKATIME_DEFAULT_LAYOUT,
      }));
    } else if (cardType === CardType.WAKATIME) {
      setCardOptions((prev) => ({
        ...prev,
        langsCount: 6,
        selectedLanguagesLayout: LANGUAGES_DEFAULT_LAYOUT,
      }));
    }

    if (theme === getCardThemeDefault(isDark, cardCategory)) {
      setTheme(getCardThemeDefault(isDark, CATEGORY_BY_CARD_TYPE[cardType]));
    }

    setCardOptions((prev) => ({
      ...prev,
      enableAnimations: cardType !== CardType.PIN,
    }));

    setSelectedCard(cardType);
    // Go to the next stage
    setStage(2);
  };

  // Memoized so the builder keeps a stable reference across renders when its
  // inputs are unchanged. Card components consume it by value (they derive a URL
  // string), but memoizing keeps it safe to pass as a prop if any of them are
  // ever wrapped in React.memo.
  const cardBuilder = useMemo(
    () => buildCardUrl(userId, selectedCard, cardOptions),
    [userId, selectedCard, cardOptions],
  );

  // Preview builder for the customize stage, dark-themed to match the surroundings.
  const customizeCardBuilder = useMemo(
    () => cardBuilder.theme(getCardThemeDefault(isDark, cardCategory)),
    [cardBuilder, isDark, cardCategory],
  );

  // for stage four
  const themeBuilder = useMemo(
    () => cardBuilder.theme(theme),
    [cardBuilder, theme],
  );

  // for stage five
  const cardDescriptor = useCardDescriptor({
    selectedCard,
    themeBuilder,
    repo: cardOptions.repo,
    userId,
    wakatimeUser: cardOptions.wakatimeUser,
    gist: cardOptions.gist,
  });

  const contentSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // scroll to top of content section if we're scrolled down
    if (contentSectionRef.current) {
      const rect = contentSectionRef.current.getBoundingClientRect();
      if (rect.top < 0) {
        contentSectionRef.current.scrollIntoView();
        // additional offset to account for sticky progress bar
        window.scrollBy({ top: -80 });
      }
    }
  }, [stage]);

  useEffect(() => {
    if (PERSONAL_MODE) {
      return;
    }
    // After requesting GitHub access, GitHub redirects back to the app with a
    // code parameter appended to the redirect URI (which carries mode=private|public).
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    if (code === null) {
      return;
    }

    const tempPrivateAccess = url.searchParams.get("mode") === "private";
    window.history.pushState({}, "", `${url.origin}/frontend`);

    async function exchangeCode(code: string) {
      setIsLoading(true);
      try {
        const userKey = uuidv4();
        const newUserId = await authenticate(code, tempPrivateAccess, userKey);
        dispatch(login({ userId: newUserId, userKey }));
      } catch (error) {
        console.error(error);
      } finally {
        setIsLoading(false);
      }
    }

    void exchangeCode(code);
  }, [dispatch]);

  if (isLoading) {
    return (
      <div className="h-full py-8 flex justify-center items-center">
        <BounceLoader color="#3B82F6" />
      </div>
    );
  }

  return (
    <div
      ref={contentSectionRef}
      className="h-full px-2 lg:px-8 text-base-content/70"
    >
      <div className="flex flex-col">
        <div className="m-4 rounded-sm">
          <div className="lg:p-4">
            <h1 className="text-2xl text-base-content/70 font-semibold">
              {STAGE_LABELS[stage].title}
            </h1>
            <div>
              {!PERSONAL_MODE && stage === 0 && isAuthenticated ? (
                <div>
                  <p>
                    You are logged in as{" "}
                    <LinkExternal
                      href={`https://github.com/${userId}`}
                      className="text-primary hover:underline font-semibold"
                    >
                      {userId}
                    </LinkExternal>
                    .
                  </p>
                  <p>
                    {privateAccess ? (
                      <>
                        You granted GitHub-Stats-Extended access to both your{" "}
                        <b>public and private</b> contributions.
                      </>
                    ) : (
                      <>
                        You granted GitHub-Stats-Extended access to your{" "}
                        <b>public</b> contributions.
                      </>
                    )}
                  </p>
                </div>
              ) : (
                STAGE_LABELS[stage].description
              )}
              {PERSONAL_MODE && stage !== 4 && (
                <p className="mt-2">
                  Theme and layout previews use sample data. Finished cards use
                  public data for <strong>{userId}</strong>.
                </p>
              )}
            </div>
          </div>
          {!PERSONAL_MODE && stage === 0 && (
            <LoginStage
              onContinueAsGuest={() => {
                setStage(1);
              }}
            />
          )}
          {stage === 1 && (
            <SelectCardStage
              selectedCardType={selectedCard}
              onCardTypeChange={handleCardTypeChange}
            />
          )}
          {stage === 2 && (
            <CustomizeStage
              selectedCard={selectedCard}
              options={cardOptions}
              onOptionChange={setCardOption}
              card={customizeCardBuilder}
              setStage={setStage}
            />
          )}
          {stage === 3 && (
            <ThemeStage
              card={cardBuilder}
              theme={theme}
              category={cardCategory}
              onThemeChange={(theme) => {
                setTheme(theme);
                setStage(4);
              }}
            />
          )}
          {stage === 4 && (
            <DisplayStage
              filename={cardBuilder.filename()}
              link={cardDescriptor.link}
              theme={theme}
              card={themeBuilder}
              guestHint={
                PERSONAL_MODE
                  ? "GitHub may cache the image in your README."
                  : isAuthenticated
                    ? null
                    : `Replace the sample ${cardDescriptor.guestHint} with your own after copying your Markdown or URL!`
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
