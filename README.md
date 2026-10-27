<div align="center">

<img src="src/assets/banner.svg" alt="Last Man Standing 4.0" width="100%"/>

<br/>

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![IndexedDB](https://img.shields.io/badge/IndexedDB-local--first-E5398B?style=for-the-badge)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

**A local-first event management and game-control platform for _Last Man Standing 4.0_**
organised by **Elevate, the Technical Club of IIIT Nagpur**, as part of **[TantraFiesta '26](https://www.tantrafiesta.in/)**, the annual national technical festival of IIIT Nagpur.

[![TantraFiesta](https://img.shields.io/badge/Visit-tantrafiesta.in-FFB627?style=for-the-badge&labelColor=241A4C)](https://www.tantrafiesta.in/)

</div>

---

## Table of Contents

1. [What is Last Man Standing?](#1-what-is-last-man-standing)
2. [The Event at a Glance](#2-the-event-at-a-glance)
3. [Event Journey: From Registration to the Tiles Final](#3-event-journey-from-registration-to-the-tiles-final)
4. [How a Turn Works](#4-how-a-turn-works)
5. [Power Cards](#5-power-cards)
6. [Who Does What](#6-who-does-what)
7. [What LMS 4.0 Does](#7-what-lms-40-does)
8. [How the App Is Built](#8-how-the-app-is-built)
9. [Getting Started](#9-getting-started)
10. [Question Bank Format](#10-question-bank-format)
11. [Data Persistence, Backup and Recovery](#11-data-persistence-backup-and-recovery)
12. [Running the Event: Organiser Guide](#12-running-the-event-organiser-guide)
13. [Development and Testing](#13-development-and-testing)
14. [Design Principles](#14-design-principles)
15. [Troubleshooting and FAQ](#15-troubleshooting-and-faq)
16. [Glossary](#16-glossary)
17. [Organised By](#17-organised-by)

---

## 1. What is Last Man Standing?

**Last Man Standing** is a **team-based elimination event**. Teams answer questions, and the result of each answer, combined with the event's rules, decides what happens next. Teams also hold **physical power cards** that introduce strategic choices and can change the flow of the game. The event runs from a large field of teams down to a small set of qualifiers who move on to the **Tiles final round**.

**LMS 4.0** is the software the organisers use to run it. It gives them one live screen for the questions, the timer, the wheel, the eliminations, the card effects and the qualification race, so the game is run **consistently, fairly and with fewer manual errors**.

> **Local-first.** Everything runs in a browser on **one laptop**. No cloud backend, no accounts, no remote game server.

```mermaid
flowchart LR
    T["👥 20 teams<br/>80 participants"] --> R1["❓ Round 1<br/>question turns<br/>and eliminations"]
    R1 -->|"5 teams qualify"| F["🏁 Tiles final round"]
    F --> W["🏆 Winner"]
    style T fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style R1 fill:#FFB627,stroke:#241A4C,color:#241A4C
    style F fill:#E5398B,stroke:#241A4C,color:#fff
    style W fill:#241A4C,stroke:#FFB627,color:#F5EEDC
```

---

## 2. The Event at a Glance

| | |
|---|---|
| **Event** | Last Man Standing 4.0 |
| **Fest** | [TantraFiesta '26](https://www.tantrafiesta.in/), IIIT Nagpur |
| **Organiser** | Elevate, Technical Club of IIIT Nagpur |
| **Teams** | 20 |
| **Team size** | 4 participants |
| **Total participants** | 80 |
| **Question timer** | 30 seconds by default |
| **Qualifiers** | 5 teams advance from Round 1 to the Tiles final |
| **Power cards** | 22 physical cards, handled by organisers |
| **Question format** | Four options per question, one correct answer |

### The pieces of the game

```mermaid
mindmap
  root((Last Man<br/>Standing 4.0))
    Teams
      20 teams
      4 participants each
      Elimination status
    Questions
      Random and never repeated
      4 options, 1 correct
      30 second timer
    Wheel
      Picks an eligible participant
      Used when the rules require it
    Power cards
      22 physical cards
      Effects applied by organisers
    Progression
      Round 1
      5 teams qualify
      Tiles final round
```

---

## 3. Event Journey: From Registration to the Tiles Final

```mermaid
flowchart TD
    A["📋 Teams register<br/>20 teams x 4 participants"] --> B["🛠️ Organisers load the question bank<br/>and set up teams in LMS 4.0"]
    B --> C["▶️ Round 1 begins"]
    C --> D["❓ A team gets a question"]
    D --> E["⚙️ Turn is resolved<br/>see How a Turn Works"]
    E --> F{"Participant or<br/>team eliminated?"}
    F -- "Yes" --> G["Status updated<br/>in the game state"]
    F -- "No" --> H["Game state unchanged"]
    G --> I{"5 teams<br/>qualified?"}
    H --> I
    I -- "Not yet" --> D
    I -- "Yes" --> J["🏁 Round 1 ends"]
    J --> K["🧩 Tiles final round<br/>with the 5 qualified teams"]
    style A fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style C fill:#FFB627,stroke:#241A4C,color:#241A4C
    style J fill:#E5398B,stroke:#241A4C,color:#fff
    style K fill:#E5398B,stroke:#241A4C,color:#fff
```

> [!NOTE]
> **Rule details for organisers to fill in.** This README describes the structure the software supports. Specific outcomes, such as exactly what a wrong answer costs a team, how the wheel result is applied, and how the Tiles final is played, are decided by the event rulebook. Add them to the section below so participants and volunteers share one reference.

<details>
<summary><b>Event rulebook summary (to be completed by the organising team)</b></summary>

| Topic | Rule |
|---|---|
| Outcome of a correct answer | _To be added_ |
| Outcome of a wrong answer | _To be added_ |
| When the wheel is used | _To be added_ |
| What the wheel result means | _To be added_ |
| How a team is eliminated | _To be added_ |
| How the 5 qualifiers are determined | _To be added_ |
| Tiles final round format | _To be added_ |
| Power card list and effects | _To be added_ |

</details>

---

## 4. How a Turn Works

Every question follows the same loop. The application selects, verifies and records. The organiser presents, decides and confirms.

<div align="center">
  <img src="src/assets/workflow.svg" alt="The eight steps of one turn: select question, start the timer, record answer, verify, review action, spin the wheel, confirm outcome, update state" width="100%"/>
</div>

### Who does what during a turn

```mermaid
sequenceDiagram
    autonumber
    actor Team as Team
    actor Org as Organiser
    participant App as LMS 4.0
    participant DB as IndexedDB

    App->>App: Pick an unused question at random
    Org->>Team: Present the question
    Org->>App: Start the timer (30 s default)
    Team-->>Org: Gives an answer
    Org->>App: Record the team's answer
    App->>App: Compare with the correct answer
    App-->>Org: Show result and proposed game action
    Org->>App: Review and confirm the action
    opt Rules require a wheel outcome
        App->>App: Randomly pick an eligible participant
        App-->>Org: Show the selected participant
        Org->>App: Confirm the outcome
    end
    App->>DB: Save the updated game state
    App-->>Org: Ready for the next question
```

### The turn as a state machine

```mermaid
stateDiagram-v2
    [*] --> QuestionSelected: Random unused question
    QuestionSelected --> TimerRunning: Organiser starts timer
    TimerRunning --> AnswerRecorded: Organiser records answer
    TimerRunning --> TimeExpired: Timer reaches zero
    TimeExpired --> AnswerRecorded: Organiser decides how to proceed
    AnswerRecorded --> Verified: App checks the answer
    Verified --> ActionReview: Organiser reviews outcome
    ActionReview --> WheelSpin: Rules require the wheel
    ActionReview --> Resolved: Organiser confirms
    WheelSpin --> Resolved: Organiser confirms outcome
    Resolved --> QuestionSelected: Next turn
    Resolved --> [*]: Round complete
```

### The timer

```mermaid
flowchart LR
    S["▶️ Organiser starts<br/>30 s timer"] --> R["⏱️ Countdown runs"]
    R --> Q{"Answer recorded<br/>before zero?"}
    Q -- "Yes" --> V["Answer verified"]
    Q -- "No, time expires" --> N["🔔 Organiser is notified"]
    N --> D["Organiser decides<br/>what happens next"]
    style N fill:#E5398B,stroke:#241A4C,color:#fff
    style D fill:#FFB627,stroke:#241A4C,color:#241A4C
```

> [!IMPORTANT]
> **Timer expiration never judges an answer, eliminates a participant, or advances the game by itself.** It only notifies the organiser. Every consequential decision stays under organiser control.

### Answer checking

The organiser enters the team's answer. LMS 4.0 compares it with the `Correct Answer` stored in the question bank and shows the result. The organiser then reviews the proposed action and confirms it.

```mermaid
flowchart LR
    A["Organiser enters<br/>team's answer"] --> B{"Matches Correct Answer<br/>in the question bank?"}
    B -- "Yes" --> C["Marked correct"]
    B -- "No" --> D["Marked incorrect"]
    C --> E["Proposed game action shown"]
    D --> E
    E --> F{"Organiser<br/>confirms?"}
    F -- "Yes" --> G["Action applied<br/>state saved"]
    F -- "No" --> H["No change<br/>organiser can review again"]
```

### The wheel

When the rules call for a wheel outcome, the application randomly selects from the **eligible** participants only.

```mermaid
flowchart LR
    A["Rules require<br/>a wheel outcome"] --> B["Build the list of<br/>eligible participants"]
    B --> C["🎡 Random selection"]
    C --> D["Selected participant shown"]
    D --> E{"Organiser<br/>confirms outcome?"}
    E -- "Yes" --> F["Outcome applied"]
    E -- "No" --> G["No change"]
```

---

## 5. Power Cards

The event has **22 physical power cards**. They introduce strategy: a team can choose when to use a card to change how a turn plays out.

**How the cards and the app fit together**

- Cards are **physical** and are managed by the **event organisers**.
- LMS 4.0 **applies the configured effect** of a card once the organiser selects it and confirms.
- LMS 4.0 does **not** track which team owns which card, and has no digital inventory.

```mermaid
flowchart TD
    A["🃏 A team plays a<br/>physical power card"] --> B["Organiser selects the<br/>card in LMS 4.0"]
    B --> C{"Is the card valid in<br/>the current game state?"}
    C -- "No" --> D["Rejected with a reason<br/>state unchanged"]
    C -- "Yes" --> E["Effect is previewed"]
    E --> F{"Organiser<br/>confirms?"}
    F -- "No" --> G["Cancelled<br/>state unchanged"]
    F -- "Yes" --> H["Effect applied to the game"]
    H --> I["State saved locally"]
    style A fill:#E5398B,stroke:#241A4C,color:#fff
    style H fill:#FFB627,stroke:#241A4C,color:#241A4C
```

> [!TIP]
> Add the full list of the 22 cards and their effects to the rulebook summary in [section 3](#3-event-journey-from-registration-to-the-tiles-final), so teams and volunteers can look up a card quickly.

---

## 6. Who Does What

| Role | Responsibilities |
|---|---|
| **Participants and teams** | Answer questions within the time limit, and decide when to play power cards. |
| **Organiser at the laptop** | Operates LMS 4.0: starts the timer, records answers, reviews and confirms every consequential action, and applies card effects. |
| **Volunteers and hosts** | Present questions, manage physical power cards, and keep the floor running. |
| **Audience** | Follows progress on the projector display. |
| **LMS 4.0** | Selects questions, runs the timer, verifies answers, runs the wheel, tracks state and saves progress. It never makes consequential decisions on its own. |

```mermaid
flowchart LR
    subgraph Floor["On the floor"]
        TM["👥 Teams"]
        VL["🙋 Volunteers"]
        CD["🃏 Physical cards"]
    end
    subgraph Desk["At the desk"]
        OR["🧑‍💼 Organiser"]
        LP["💻 Laptop running LMS 4.0"]
    end
    subgraph Screen["On the projector"]
        PR["📽️ Live game display"]
    end
    TM -->|"answers"| VL
    VL -->|"relays answers and card plays"| OR
    CD -.->|"played by teams"| VL
    OR <-->|"operates"| LP
    LP -->|"shows"| PR
    PR -.->|"watched by"| TM
```

---

## 7. What LMS 4.0 Does

| | Feature | Description |
|---|---|---|
| 👥 | **Team and Participant Management** | Track teams, members, elimination status and qualification progress. |
| 🎲 | **Automated Question Selection** | Select questions at random from the bank, with no repeats during the game. |
| 📥 | **Question Bank Import** | Load questions from CSV, with validation of the required columns and answer options. |
| ⏱️ | **Configurable Timer** | Run timed rounds and notify the organiser when time expires. |
| ✅ | **Answer Verification** | Compare the organiser-entered answer with the correct answer in the bank. |
| 🎡 | **Random Wheel Selection** | Randomly select an eligible participant when the rules call for a wheel outcome. |
| 🃏 | **Power Card Management** | Apply the effects of the 22 physical power cards through an organiser-controlled workflow. |
| 🛡️ | **Confirmation-Based Actions** | Require organiser confirmation before consequential actions are applied. |
| 💾 | **Persistent Game State** | Save progress locally and recover an active session after a refresh or interruption. |
| 🔁 | **Backup and Restore** | Export and restore game data for recovery and continuity. |
| 📊 | **Live Game Progress** | Track active turns, team status, eliminations and qualification progress. |

> [!NOTE]
> Feature availability depends on implementation status. Check the project's current implementation and test results before relying on any feature during a live event.

### What the app deliberately does not do

- It does not judge answers, eliminate anyone, or advance the game when the timer expires.
- It does not apply consequential actions without organiser confirmation.
- It does not track physical card ownership or inventory.
- It does not need accounts, cloud sync or a game server.

---

## 8. How the App Is Built

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build tool | Vite |
| Styling | Tailwind CSS |
| Local persistence | IndexedDB |
| Testing | Vitest |

### Conceptual architecture

```mermaid
flowchart TB
    subgraph UI["Organiser Dashboard · React and Tailwind"]
        Q["Question import<br/>and selection"]
        TM["Timer controls"]
        WH["Wheel selection"]
        PC["Power card workflow"]
        PJ["Projector-friendly views"]
    end
    subgraph ENG["Game Engine · TypeScript"]
        ST["Game state"]
        TU["Teams and turns"]
        EL["Elimination and<br/>qualification"]
        CE["Card effects<br/>and validation"]
    end
    subgraph PER["Persistence and Recovery"]
        IDB[("IndexedDB")]
        BK["Backup and restore"]
    end
    UI <--> ENG
    ENG <--> PER
    style UI fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style ENG fill:#241A4C,stroke:#E5398B,color:#F5EEDC
    style PER fill:#33276A,stroke:#FFB627,color:#F5EEDC
```

### Conceptual data model

```mermaid
erDiagram
    SESSION ||--o{ TEAM : contains
    TEAM ||--|{ PARTICIPANT : has
    SESSION ||--o{ TURN : records
    TURN }o--|| QUESTION : uses
    TURN }o--|| TEAM : "played by"
    TURN ||--o{ EVENT_LOG : produces
    SESSION ||--o{ EVENT_LOG : keeps
    SESSION ||--o{ USED_QUESTION : tracks
    QUESTION ||--o| USED_QUESTION : "marked as"
    TEAM {
        string status
        boolean qualified
    }
    PARTICIPANT {
        string name
        boolean eliminated
    }
    QUESTION {
        string domain
        string difficulty
    }
```

> The diagrams in this section describe the intended layering and data. Consult the repository for the exact module layout and types.

---

## 9. Getting Started

### Prerequisites

- **Node.js**, a version compatible with the project's dependencies
- **npm**
- **Git**

### Installation

```bash
# Clone the repository and enter it
git clone <repository-url>
cd <project-directory>

# Install dependencies
npm install

# Start the development server
npm run dev
```

Open the local URL printed by Vite in your terminal.

### Commands

| Purpose | Command |
|---|---|
| Development server | `npm run dev` |
| Production build | `npm run build` |
| Run tests | `npx vitest run` |
| TypeScript check | `npx tsc -b --noEmit` |

```mermaid
flowchart LR
    A["git clone"] --> B["npm install"]
    B --> C["npm run dev"]
    C --> D["Open the Vite URL<br/>in a modern browser"]
    B --> E["npx vitest run"]
    B --> F["npx tsc -b --noEmit"]
    B --> G["npm run build"]
```

### Project structure

The exact structure may change as development progresses. The project follows a React and TypeScript architecture with game logic, UI components, persistence and tests organised within the repository.

```text
LMS-4.0/
├── src/
├── public/
├── assets/            # README banner and workflow graphics
├── package.json
├── vite.config.ts
├── tsconfig.json
└── README.md
```

---

## 10. Question Bank Format

Question banks are CSV files with these **exact column names and order**:

```csv
Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
```

**Example row**

```csv
Alice,Networking,Easy,Which layer of the OSI model handles routing?,Physical,Data Link,Network,Transport,Network,Routing between networks happens at the Network layer (Layer 3).
```

### Column guide

| Column | Purpose |
|---|---|
| `Name` | Name tied to the question entry |
| `Domain` | Category of the question |
| `Difficulty` | Difficulty description |
| `Question` | The question text |
| `Option1` to `Option4` | The four answer options |
| `Correct Answer` | Must **exactly match** one of the four options |
| `Explanation` | Why the answer is correct |

### Rules

- Keep the exact **ten-column** schema and order.
- **Do not** add an ID, Round, Source or any other column.
- Every question needs **four** options.
- `Correct Answer` must **exactly match** `Option1`, `Option2`, `Option3` or `Option4`.
- Use `Domain` to categorise and `Difficulty` to describe difficulty.
- The **application** tracks used questions and prevents repeats. Never add tracking columns to the CSV.

```mermaid
flowchart TD
    F["📄 questions.csv"] --> H{"Header has the 10 exact<br/>columns in order?"}
    H -- "No" --> E1["❌ Import rejected"]
    H -- "Yes" --> O{"Each row has 4 options and<br/>Correct Answer matches one?"}
    O -- "No" --> E2["❌ Invalid rows reported"]
    O -- "Yes" --> B["✅ Questions added to the bank"]
    B --> S["Random selection<br/>unused questions only"]
    S --> U["Used question tracked<br/>by the app, never repeated"]
```

> [!WARNING]
> A temporary testing question bank may be used during development. **Replace it with the verified final question bank before the live event.**

---

## 11. Data Persistence, Backup and Recovery

LMS 4.0 saves game state locally in **IndexedDB**. The saved state covers the active session, question usage, turn state, timer information and event history.

```mermaid
flowchart TD
    A["Organiser confirms an action"] --> B["State written to IndexedDB"]
    B --> C{"Browser refreshed<br/>or interrupted?"}
    C -- "No" --> D["Game continues"]
    C -- "Yes" --> E["App reloads"]
    E --> F{"Active session<br/>found?"}
    F -- "Yes" --> G["✅ Session recovered"]
    F -- "No" --> H["Restore from an<br/>exported backup"]
    H --> G
    style G fill:#FFB627,stroke:#241A4C,color:#241A4C
```

### Backup routine

```mermaid
flowchart LR
    A["Before the event:<br/>export a backup"] --> B["Store it somewhere safe<br/>for example a USB drive"]
    B --> C["During the event:<br/>export at natural breaks"]
    C --> D["After the event:<br/>keep the final export"]
```

> [!CAUTION]
> - Test recovery and backup restoration **before** the event.
> - Keep a verified backup in a safe location.
> - **Do not clear the browser's site data** while a game is in progress.
> - Use the **same browser profile** on the same laptop for the whole event, since IndexedDB data is tied to it.

---

## 12. Running the Event: Organiser Guide

### Run of show

```mermaid
flowchart LR
    A["1️⃣ Before the day<br/>test, rehearse,<br/>verify questions"] --> B["2️⃣ Setup<br/>laptop, projector,<br/>backup ready"]
    B --> C["3️⃣ Load data<br/>import final question bank,<br/>confirm teams"]
    C --> D["4️⃣ Round 1<br/>run turns,<br/>confirm every action"]
    D --> E["5️⃣ Qualification<br/>5 teams advance"]
    E --> F["6️⃣ Tiles final"]
    F --> G["7️⃣ Wrap up<br/>export final backup"]
```

### Pre-event checklist

- [ ] `npx vitest run` passes
- [ ] `npx tsc -b --noEmit` passes
- [ ] `npm run build` succeeds
- [ ] Verified **final** question bank imported, and the temporary test bank removed
- [ ] All game rules and the **22 power-card effects** checked against the event rulebook
- [ ] Backup exported and restoration tested
- [ ] Refresh and interruption recovery tested mid-game
- [ ] Full rehearsal done with representative teams, questions and card interactions
- [ ] Projector display checked for readability from the back of the room
- [ ] Laptop charged and plugged in, with sleep and auto-update disabled
- [ ] Browser site data protected from accidental clearing

### During the game

- Read the proposed action on screen **before** confirming it.
- Treat the timer as a notification only. Decide what happens when it expires.
- Export a backup at natural breaks between rounds.
- If something looks wrong, **do not confirm**. Review first.

---

## 13. Development and Testing

Development is organised in five phases:

```mermaid
flowchart LR
    P1["1️⃣ Game Engine<br/><sub>state, teams, turns, timer,<br/>elimination, qualification</sub>"] --> P2["2️⃣ Power Cards<br/><sub>definitions, effects,<br/>validation, confirmation</sub>"]
    P2 --> P3["3️⃣ Persistence and Recovery<br/><sub>local storage, session recovery,<br/>backup and restore</sub>"]
    P3 --> P4["4️⃣ Organiser Dashboard<br/><sub>import, selection, timer,<br/>wheel, engine integration</sub>"]
    P4 --> P5["5️⃣ Integration Testing<br/><sub>end-to-end game and<br/>recovery scenarios</sub>"]
    style P1 fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style P2 fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style P3 fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style P4 fill:#33276A,stroke:#FFB627,color:#F5EEDC
    style P5 fill:#E5398B,stroke:#241A4C,color:#fff
```

### Release gate before a live event

```mermaid
flowchart TD
    A["Code ready"] --> B["npx vitest run"]
    B --> C{"Tests pass?"}
    C -- "No" --> X["Fix and retry"]
    C -- "Yes" --> D["npx tsc -b --noEmit"]
    D --> E{"No type errors?"}
    E -- "No" --> X
    E -- "Yes" --> F["npm run build"]
    F --> G{"Build succeeds?"}
    G -- "No" --> X
    G -- "Yes" --> H["Full rehearsal<br/>including recovery"]
    H --> I{"Rehearsal clean?"}
    I -- "No" --> X
    I -- "Yes" --> J["✅ Ready for the event"]
    X --> A
    style J fill:#FFB627,stroke:#241A4C,color:#241A4C
```

---

## 14. Design Principles

| Principle | What it means |
|---|---|
| 🧑‍⚖️ **Organiser-controlled outcomes** | The app assists with decisions but never silently applies consequential actions. |
| 🎲 **Fair randomisation** | Question selection and wheel selection follow the applicable random-selection rules. |
| ♻️ **No repeated questions** | Used questions are tracked separately from the CSV schema. |
| 🛟 **Recoverable state** | Progress survives refreshes and recoverable interruptions. |
| 🧩 **Minimal operational complexity** | One laptop, no accounts, no cloud services, no digital card-inventory workflows. |
| 📽️ **Event-first interface** | Important information is easy to read and operate live, including on a projector. |

---

## 15. Troubleshooting and FAQ

<details>
<summary><b>The page refreshed or the browser closed mid-game. Is progress lost?</b></summary>

No. The game state is saved to IndexedDB. Reopen the app in the **same browser profile** and the active session should be recovered. If it is not, restore from your latest exported backup.
</details>

<details>
<summary><b>The timer hit zero. Does the team get eliminated automatically?</b></summary>

No. Timer expiry only notifies the organiser. The organiser decides how to proceed.
</details>

<details>
<summary><b>Can the same question appear twice?</b></summary>

No. The app tracks used questions and selects only from unused ones.
</details>

<details>
<summary><b>Does the app track which team holds which power card?</b></summary>

No. Cards are physical and handled by organisers. The app only records and applies the effect of a card when the organiser selects and confirms it.
</details>

<details>
<summary><b>My CSV import was rejected. Why?</b></summary>

Check that the header matches the ten columns exactly and in order, that every row has four options, and that `Correct Answer` exactly matches one of them, including spelling, spacing and case. Do not add extra columns.
</details>

<details>
<summary><b>Do I need an internet connection during the event?</b></summary>

The app has no cloud backend and needs no accounts or remote server. Install dependencies and build beforehand, and rehearse on the actual laptop.
</details>

<details>
<summary><b>Where do I clear data to start a fresh game?</b></summary>

Export a backup first. Then use the app's reset option if available, or clear the site data for the app **only when no game is in progress**.
</details>

---

## 16. Glossary

| Term | Meaning |
|---|---|
| **LMS** | Last Man Standing |
| **Turn** | One question cycle, from selection to resolution |
| **Organiser** | The person operating the app and confirming game actions |
| **Eligible participant** | A participant who can currently be chosen by the wheel |
| **Wheel** | Random selection of an eligible participant when the rules require it |
| **Power card** | A physical card that changes how a turn plays out |
| **Qualified team** | One of the 5 teams that advance from Round 1 to the Tiles final |
| **Tiles final** | The final round for the qualified teams |
| **Question bank** | The CSV of questions loaded into the app |
| **Local-first** | Data lives on the laptop in the browser, with no cloud backend |
| **IndexedDB** | The browser database used to save game state |
| **TantraFiesta** | The annual national technical festival of IIIT Nagpur |

---

<div align="center">

## 17. Organised By

**Elevate, Technical Club of IIIT Nagpur**

**Event:** Last Man Standing 4.0 &nbsp;·&nbsp; **Fest:** [TantraFiesta '26](https://www.tantrafiesta.in/)

<sub>LMS 4.0 is an event-specific game management application. Verify all game rules, card effects and recovery procedures before using it in a live event.</sub>

</div>
