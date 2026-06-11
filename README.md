# Mystery Manor Online

A Clue-inspired browser mystery game built with HTML, CSS, and JavaScript.

## Features

- Single-player mode with computer detectives
- Pass-and-play local multiplayer
- Online multiplayer with 6-character game codes
- Private hands for online players
- Interactive board with rooms, hallways, tokens, doors, and a center Guessing Room
- Dice movement
- Suggestions from rooms
- Final accusations only from the Guessing Room
- Wrong final accusation eliminates the player
- Clock cards: drawing the final clock card eliminates the player
- Private detective notes saved in the browser
- Vercel-ready static site

## Files

- `index.html`
- `style.css`
- `script.js`
- `firebase-config.js`

## Deploy to Vercel

1. Create a GitHub repository.
2. Upload all files in this folder.
3. Go to Vercel.
4. Add New Project.
5. Import the GitHub repository.
6. Use:
   - Framework Preset: Other
   - Build Command: leave blank
   - Output Directory: leave blank or `.`
7. Deploy.

## Enable online multiplayer

Single-player and pass-and-play work immediately.

For online multiplayer:

1. Go to Firebase Console.
2. Create a Firebase project.
3. Enable Firestore Database.
4. Enable Authentication → Anonymous sign-in.
5. Create a Web App in Project Settings.
6. Copy the Firebase config.
7. Paste it into `firebase-config.js`.

## Firestore rules for testing

Use these for a school/hobby prototype only. They allow anonymous players to read and write game rooms.

```txt
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /mysteryGames/{gameId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

For a public game, tighten the rules before sharing widely.

## Important note

This is a fan-made Clue-style game, not an official Clue product. The names and story are original.
