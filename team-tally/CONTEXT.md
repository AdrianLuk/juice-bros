# Team Tally

A scoring app for captained team events at `/tools/team-tally`. An Organizer builds the night, Team Tally writes the brief they paste into the group chat, captains report scores from their phones, and the night sorts itself into Flights and ends on a results page. It replaces a whiteboard and a spreadsheet kept by hand.

It was designed (2026-10-08) around one organizer's Tuesday night at Backyard: 12 to 14 teams of four, each team playing one opening Matchup and then one Flight Matchup. That is still the default. Since 2026-12-01 (issue #747) setup can also give a night two Opening rounds and a one-Round Flight Length, for a night of strong teams short on time. Other team formats (MLP-style gender doubles, for one) are a reason to add a second Format later, not something to generalise for now.

Team Tally shares the site's sign-in with Booking Buddy and On Deck and nothing else. It has no Club, no Queue and no event log.

## Language

### The night

**Team Event**:
One night of captained team play, owned by the Organizer who built it. It runs in two stages, its Opening rounds (one, or two) and the Flights, and then ends on its results page, which stays up. It ends when its last Flight is done, or when the Organizer ends the night with a Flight still open.
_Avoid_: Session (On Deck's word for an open-play night), tournament, league night

**Organizer**:
The signed-in person who builds and owns a Team Event. They can edit anything at any point, but the night is designed to run without them: captains report, finish and seed it.
_Avoid_: admin, host

**Superadmin**:
The site owner's account, which acts as the Organizer of every Team Event, so they can fix a night for another Organizer on the spot. It is a single row added by hand in the database; no screen grants it.

**Opening round**:
The set of Matchups the Organizer pairs by hand before the Flights, every Team in one. A night has one, or two: the second round's Match k plays on the first round's Match k court pair, is numbered on from the first round (Match 3 and 4 after Match 1 and 2), and never repeats a first-round pairing. A Team moves to its second-round Matchup as soon as its own first-round Matchup is done; that Matchup is then its **current Matchup**, and its Flight once it has one. When an Organizer says "round" about the night, they mean an Opening round, never a Round.
_Avoid_: round, on its own (a Round is inside a Matchup)

**Brief**:
The message the Organizer pastes into the group chat before the night. Team Tally writes it from the Team Event: the Matchups with their court pairs (the second Opening round by Team name only, under SECOND ROUND), each team's roster and home court, the round and game format, the Flights, one Score Link per team and the Public Link. A brief from before Team Tally existed can be pasted back in to prefill setup.

### Teams and players

**Team**:
Four players who play together for one Team Event only. Teams are made up fresh each night; a nickname such as "Golden Set" can move to a different captain the next week, and nothing links one night's team to another's.

**Captain**:
The first player on a Team's line. The captain plays every Round, partnering a different teammate each time, always against the opposing captain.

**Player slot**:
A, B or C: the order in which the captain partners their three teammates. The Organizer sets it from what they know of the players; either captain can rename their own team's slots at any point on the night, and reorder any slot whose Round has no score yet in the Team's current Matchup (see Opening round). Players are names only, never accounts, and a slot holding a substitute is the same slot, so a rename is always allowed.

**Home court**:
The court a Team meets on, one of its Matchup's court pair. It decides nothing about who plays where. The Organizer types it, or taps it on a Venue's map: the first court tapped for a Matchup is the red Team's, the second the blue Team's. Either way it is stored as the same text.

### Play

**Matchup**:
Two Teams playing three Rounds (one, in a one-Round Flight) on a pair of adjacent courts. The term is Matchup in code, tests and docs. On screens a Matchup is labelled by its brief number ("Match 1 · Courts 16 & 19"), as the Brief prints it ("MATCH 1"), so players can find it from the brief they were sent. "Match" stays a display label and never names an identifier.
_Avoid_: Match, outside that label (Pickle Point Pal's word for a scored contest between two sides)

**Court pair**:
The two adjacent courts a Matchup plays on. Which of the two is the captains' court does not matter and is not recorded. Adjacent means touching on the Venue's grid: two courts that share an edge, never a corner. With a Venue picked, setup only lets a pair be tapped that way; typed Home courts are taken as the Organizer typed them.

**Venue**:
A facility the Organizer drew once on the court grid (shared UI, see `CONTEXT-MAP.md`) and saved to their account by name, as many as they want. In setup they pick one and tap each opening Matchup's Court pair on it. A Venue is only a way to fill in Home courts: a Team Event never records which Venue it used, so forgetting a Venue changes no night. Without one, setup takes typed Home courts as it always has.
_Avoid_: facility, club (Team Tally owns no Club), layout

**Round**:
Two Games played at the same time: a captains' game and a teammates' game. A Matchup has three. Round 1 is the captains with their Player A, Round 2 with B, Round 3 with C.

**Captains' game** and **teammates' game**:
The two Games in a Round. In the captains' game each captain partners that Round's slot; the other two players on each side play the teammates' game.

**Game**:
One scored game: first to 11, win by 2, or a 15-minute cap. It records two scores and which Team (or the Organizer) last edited it. A score saves unless a side past 11 leads by more than 2, which no game can end on.
_Avoid_: Match

**Team score**:
A Team's total points across the Games of a Matchup (six, or two in a one-Round Flight). It is what ranks Teams, not Games won.

**Dreambreaker**:
The rotating singles tiebreak a tied Matchup plays. Team Tally records only who won it; its points never count toward a Team score.

**Matchup done**:
Either captain's tap that says a Matchup is over. It needs every Game scored (six, or two in a one-Round Flight), and a Dreambreaker winner if the Matchup is tied, and it locks the Matchup's scores until the Organizer reopens it.

### Flights and results

**Seeding**:
Ranking every Team on its opening Team score, added up over both Opening rounds on a two-round night, to place it in a Flight. Every other count is added up the same way. A tie is broken by the Matchup winner when the two Teams played each other, then point differential, then Games won, then the Organizer; the standings say which rule decided. Seeding happens by itself when the last opening Matchup of the last Opening round is done, or when the Organizer taps Seed now. When it happens by itself, a tie on every count across a Flight line is placed in setup order with nobody choosing; the Organizer can still put the lower Team ahead, which swaps the two Teams between the two Flights, until either Flight has a score.

**Flight**:
A performance division of two Teams, ranked by Seeding: the top two are Flight A, the next two Flight B, and so on. There are as many Flights as first-round Matchups. Each Flight plays one Matchup, of the night's Flight length, on one of the first round's court pairs, and its winner is that Flight's champion. Nothing to do with aircraft.
_Avoid_: bracket, pool (Match Mixer's word)

**Flight length**:
How many Rounds a Flight Matchup has: three (the default), or one, where the captain and Player A play the other captain and their Player A and the other two play each other. A tie still plays a Dreambreaker. The Organizer picks it at setup and can change it on the night until any Flight has a score.

**Final places**:
Every Team's finishing position: Flight A's champion first, its runner-up second, Flight B's champion third, and down. The summary at the top of the results page leads with the champions, then the final places. A Flight that was never done leaves its two places blank, and the results mark it "Not played out" rather than sliding later Flights up.

**End the night**:
The Organizer ends a night that is in its Flights without every Flight played out, for a night that broke up early. Each open Flight that could be marked done is, as the Organizer; every other open Flight keeps its scores and its places stay blank. The Superadmin can do it too. It needs the Flights placed, and a night still in its opening round is deleted instead.

**Resume the night**:
The undo of End the night: a night ended with a Flight still open goes back to its Flights, and that Flight's Score Link takes scores again. Flights that End the night marked done stay done; reopen one to change it. A night that finished on its own has every Flight done, so reopening a Flight is its way back.

### Links

**Score Link**:
A Team's link, carrying a random token, printed under that Team in the Brief. Whoever holds it can enter scores for that Team's Matchups, edit the Team's slots and tap Matchup done. It needs no account and turns read-only when the Team Event ends, and takes scores again if the Organizer resumes the night.

**Public Link**:
The read-only link to standings, Matchups, Flights and the results. It lays itself out for whatever screen opens it: a big-screen layout for a venue TV or a laptop, a scrolling one for a phone.
