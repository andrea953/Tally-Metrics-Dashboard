import { getTallySlackAggregate, type TallySlackHistory } from "./tally-slack";
import { getTallySourceHistory, type TallySourceHistory } from "./tally-source";

export class LiveIntakeUnavailableError extends Error {
  constructor() {
    super("Live intake unavailable. Tally and Slack could not be checked. No historical data has been substituted.");
    this.name = "LiveIntakeUnavailableError";
  }
}

type IntakeLoaders = {
  tally: (refreshToken?: string) => Promise<TallySourceHistory>;
  slack: (refreshToken?: string) => Promise<TallySlackHistory>;
};

/** Fall back only to another live source, never to the archived digest. */
export async function loadLiveIntake(
  refreshToken?: string,
  loaders: IntakeLoaders = { tally: getTallySourceHistory, slack: getTallySlackAggregate },
  onFailure: (source: string, error: unknown) => void = () => {},
): Promise<{ history: TallySlackHistory; tallyHistory?: TallySourceHistory }> {
  try {
    const history = await loaders.tally(refreshToken);
    return { history, tallyHistory: history };
  } catch (error) {
    onFailure("Tally", error);
  }
  try {
    return { history: await loaders.slack(refreshToken) };
  } catch (error) {
    onFailure("Slack", error);
    throw new LiveIntakeUnavailableError();
  }
}
