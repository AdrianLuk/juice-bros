# Dink Dine & Drink

An app for the Juice Bros friends' DDD events (several a year) (route `/tools/ddd`): four
drafted Teams, a singles round to seed them, then MLP-style team Matchups where every Game
is played against a DUPR Spread and missing it costs the Team shots. It replaces the spreadsheet the
event has run on. Separate from Team Tally (see `CONTEXT-MAP.md`), though built the same
way.

Being settled in a grilling session; the live record is `docs/grills/dink-dine-drink.md`.

## Language

### People

**Organizer**:
Someone on the DDD Organizer list. Any Organizer can create a DDD and edit every DDD:
its roster, Lineups, Spreads, courts, scores and punishments. Lilliana is the main
Organizer; Godfrey, who audits the Spreads, is another. Organizers sign in, and join the
list through an invite link from an Organizer already on it.

**Superadmin**:
Adrian's account, which can do anything on any DDD, including what Organizers cannot.

### The event

**DDD**:
One Dink Dine & Drink event: a name, a date, a play venue (the courts) and a dine & drink
venue (where everyone eats and drinks after). Several happen a year.

### Teams and players

**Team**:
One of the four drafted sides at a DDD (always four, for now), about six players, led by a Captain.

**Captain**:
The player who leads a Team and submits its Lineup. Each Team stores its Captain, picked by
an Organizer in the roster editor. A paste sets it from "(C)" after a player's name (the
mark is stripped, never stored) or, failing that, the player whose name matches the Team
name. A Team with no Captain is flagged, not refused.

**Ratings**:
Each player's three numbers: DUPR (real pickleball, 3 decimals), DUAR (alcohol) and DUSR
(singing), both 1.0 to 7.0 with 1 decimal. Any of them can be blank. The **Average
Rating** is the mean of the ratings that are filled in; with none filled in it shows "–".

**Lineup**:
A Team's four doubles Pairs for the whole day: men's doubles, women's doubles and two
mixed doubles. It is named once before the event and the same Pairs play every doubles
Matchup that day. Every player is in one or two Pairs; a Team short on men or women fills
the gaps with the same players playing twice. A Lineup that breaks this is flagged, not
refused. Lineups are public as soon as they are entered.

### Play

**Dreambreaker**:
The opening singles round. Every Team plays every other Team once (six Dreambreakers), two
at a time, since each Team can only be in one at once. Its results set the Seeding. Rally scoring to 21, win by 1,
with a freeze at 20: a side on 20 can only win the last point on its own serve. Every
finished Dreambreaker ends 21 to something from 0 to 20. Only the final score is
recorded.

**Rotation**:
The order a Team's players step in during a Dreambreaker, one change every 3 points. It
starts as the Team's players by DUPR, highest first, and each Team cycles its own list, so
a five-player Team's first player returns while a six-player Team sends its sixth. It is
guidance shown on the court, not a rule: it can be changed on the day.
_Avoid_: tiebreak (Team Tally's Dreambreaker is a tiebreak; this one is a round)

**Seeding**:
Ranking the four Teams 1 to 4 on their Dreambreaker results, which decides the doubles
Matchups (1 vs 4, 2 vs 3). Most Dreambreakers won ranks first. A tie is broken by, in
order: the head-to-head Dreambreaker when exactly two Teams are tied, point difference
across all three Dreambreakers, total points scored, then the Organizer's call. The
Seeding says which tiebreak decided a place, when one did. Its record reads "Dreambreakers
2-1", never a bare "2-1": on the day (2026-11-28) a bare record read as the whole day's
record and looked like the Playoff had been paired wrong.

A Dreambreaker has no Spread and costs no shots: it is scored straight up and only seeds.

**Round 2**:
The first doubles round: Seed 1 plays Seed 4 and Seed 2 plays Seed 3, one Matchup on each
court.

**Playoff**:
The last round: the two Round 2 winners play for first and second, the two Round 2 losers
for third and fourth. Same four-Game Matchups with Spreads.

**Standings**:
Where every Team stands once Round 2 starts: its seed, its Round 2 Matchup and what
decided it, and which Playoff it plays (for 1st or for 3rd). Round 2 winners list first.
Becomes the Final places once the Playoff is decided.

**Final places**:
Every Team's finishing position, first to fourth, set by the Playoff.

**Punishment**:
What a Team drinks for its Final place, set by the Organizers and editable at any time,
before or after the DDD. Defaults are bottles by place: 1 for first, 2 for second, 3 for
third, 4 for fourth. Separate from Shots, which come from the Games.

**Pair**:
Two players from one Team who play a doubles Game together, as named in the Lineup.

**Game**:
One doubles game between two Pairs in a Matchup: side-out scoring to 11, win by 2.

**Underdog's forecast**:
The points the lower-rated Pair (the Underdog) is forecast to score against the
higher-rated Pair in a Game, entered by Godfrey off DUPR's Forecast screen before the event
(the score under the underdog, e.g. 4.5 in a game to 11). It is the only number entered:
every possible pairing of two Teams has its four set ahead of time. It always ends in .5,
so no Game lands exactly on it. Code and the database still call it the spread
(`ddd_spreads`, `spread.points`); screens never do.
_Avoid_: Spread for this number (on screen Spread is DUPR's, below); handicap (it suggests a
head start added to the score; the score is never changed)

**Spread**:
DUPR's word for the gap between the two forecasts: 11 minus the Underdog's forecast (4.5
gives a Spread of 6.5). Worked out and shown beside each Game so Godfrey can check it
against DUPR; never entered.

**Spread winner**:
The Pair that wins a Game once the Spread is applied. The lower-rated Pair is the Spread
winner when its points beat the Spread, whatever the final score: a 3.5 Pair losing 11-6
against a Spread of 5.5 is the Spread winner. It is always the lower-rated Pair's points
that are measured, including in games that run past 11. On screen a Spread winner
"beat the forecast" (players' own phrase, from the event's spreadsheet), and a Matchup's
running count is "Beat the forecast so far". The name stays in code.
_Avoid_: winner, alone (say Spread winner, or "won the game outright" for the raw score)

**Forecast**:
A Pair's predicted score in a Game: 11 for the higher-rated Pair, the Underdog's forecast
for the lower-rated Pair. Its **target** is what beats it: the higher-rated Pair must
hold the other to the Spread rounded down ("Hold to 5"), the Underdog must score the Spread
rounded up ("Score 6+").

**Order of play**:
Every Team pairing's Games in the Court turns they would be played in, with each Pair's
Forecast. Shown until the Seeding is final; after that each Matchup carries its own.

**Matchup**:
Two Teams playing their four Lineup Games against each other: men's doubles, women's
doubles and two mixed doubles. The Team with more Spread winners wins it. A 2-2 split is
decided by Spread margin. A Matchup has two courts and plays its four Games in two Court turns
of two.

**Court turn**:
Two Games of one Matchup played at the same time, one on each of its courts. Two Games
that share a player can never be in the same Court turn; if a Lineup cannot be split that way,
the Games that clash play on their own (a woman in women's doubles and both mixed leaves two).
Screens never name it: a Game shows as On now, Up next or Final, with its court.
_Avoid_: Wave (rejected on screen, 2026-11-21); Match, outside a display label (Pickle Point Pal's word)

**Forecast margin**:
How far a Team's Pair beat or missed the Underdog's forecast in a Game, before rounding
(`margin` in code, once "Spread margin"): the
lower-rated Pair's points minus the Spread for that Pair's Team, and the same number
negated for the other Team. Summed over a Matchup's four Games, the larger total wins a
2-2 Matchup.
If the totals also tie, total raw points across the four Games decide it, and if those
tie, the Organizer's call. (Provisional: Adrian is confirming with the group.)

**Shots**:
What a Game costs the Team whose Pair loses against the Spread: the gap between the
lower-rated Pair's points and the Spread, rounded up, counted against that Team, not its
players. 11-3 against 5.5 is a gap of 2.5, so 3 shots go on that Team's count. Every Game
puts at least one shot on someone's count.
The drink is whatever is poured on the day.
_Avoid_: soju shots (the drink is not always soju)

### Links

**Score Link**:
One link per DDD, posted in the group chat. Whoever holds it can enter or correct any
score; each score remembers who last edited it. No account needed.

**Public Link**:
The read-only link to standings, Games, shot counts and punishments, for phones and a
venue TV.
