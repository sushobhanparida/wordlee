require('dotenv').config();
const fs = require('fs');
const express = require('express');

const words = require('./words');
const axios = require('axios');
const cors = require('cors');

// Validate word list on startup
function validateWordList() {
  const validWords = words.filter(word => 
    typeof word === 'string' && 
    word.length === 6 && 
    /^[a-zA-Z]+$/.test(word)
  );
  
  const invalidWords = words.filter(word => 
    !(typeof word === 'string' && 
    word.length === 6 && 
    /^[a-zA-Z]+$/.test(word))
  );
  
  if (invalidWords.length > 0) {
    console.warn(`Found ${invalidWords.length} invalid words:`, invalidWords);
  }
  
  console.log(`Word list validated: ${validWords.length} valid 6-letter words`);
  return validWords;
}

// Validate words on startup
const validWords = validateWordList();
const app = express();
const port = 3001;

// Simple seeded random number generator (consistent for a given seed)
function mulberry32(a) {
    return function() {
      var t = a += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t = t ^ t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
}

// Fisher-Yates (Knuth) shuffle with a seed
function seededShuffle(array, seed) {
    let currentIndex = array.length, randomIndex;
    const random = mulberry32(seed); // Get a seeded random function

    // While there remain elements to shuffle.
    while (currentIndex !== 0) {
        // Pick a remaining element.
        randomIndex = Math.floor(random() * currentIndex);
        currentIndex--;

        // And swap it with the current element.
        [array[currentIndex], array[randomIndex]] = [
            array[randomIndex], array[currentIndex]];
    }
    return array;
}

app.use(express.json());
app.use(cors({
  origin: 'https://wordlee-beta.vercel.app',
  credentials: true,
}));

app.get('/auth/discord', (req, res) => {
  const discordAuthUrl = `https://discord.com/api/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID}&redirect_uri=${encodeURIComponent('https://wordlee-ldyx.onrender.com/auth/discord/callback')}&response_type=code&scope=identify`;
  res.redirect(discordAuthUrl);
});

app.get('/auth/discord/callback', async (req, res) => {
  const { code } = req.query;

  if (code) {
    try {
      const tokenResponse = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://wordlee-ldyx.onrender.com/auth/discord/callback',
      }), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      });

      const { access_token } = tokenResponse.data;

      const userResponse = await axios.get('https://discord.com/api/users/@me', {
        headers: {
          authorization: `Bearer ${access_token}`,
        },
      });

      const user = userResponse.data;
            res.redirect(`https://wordlee-beta.vercel.app/?username=${user.username}&avatar=${user.avatar}&id=${user.id}`);
    } catch (error) {
      console.error('Error with Discord OAuth2:', error);
      res.status(500).send('Error with Discord OAuth2');
    }
  } else {
    res.status(400).send('Missing authorization code');
  }
});



app.get('/api/word-of-the-day', (req, res) => {
  const { userId } = req.query;
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  // Check if user already has a game for today
  const gameStatesPath = './gameStates.json';
  let gameStates = [];
  try {
    const data = fs.readFileSync(gameStatesPath, 'utf8');
    gameStates = JSON.parse(data);
  } catch (error) {
    console.error('Error reading gameStates.json:', error);
    gameStates = [];
  }

  const gameState = gameStates.find(
    (game) => game.userId === userId && game.date === today
  );

  if (gameState) {
    return res.json({ word: gameState.solution, gameState });
  }

  // Calculate day of year for consistent word selection
  const now = new Date();
  const istOffset = 330; // 5.5 hours in minutes
  const istTime = new Date(now.getTime() + (istOffset * 60 * 1000));
  const startOfYear = new Date(istTime.getFullYear(), 0, 0);
  const diff = istTime - startOfYear;
  const oneDay = 1000 * 60 * 60 * 24;
  const dayOfYear = Math.floor(diff / oneDay);

  // Get used words to avoid repetition
  const usedWordsPath = './usedWords.json';
  let usedWords = [];
  try {
    const data = fs.readFileSync(usedWordsPath, 'utf8');
    usedWords = JSON.parse(data);
  } catch (error) {
    console.error('Error reading usedWords.json:', error);
    usedWords = [];
  }

  // Use pre-validated words for efficiency
  if (validWords.length === 0) {
    console.error('No valid 6-letter words found in word list');
    return res.status(500).json({ error: 'No valid words available' });
  }

  // Shuffle words based on day of year for consistent daily selection
  const shuffledWords = seededShuffle(validWords.slice(), dayOfYear);
  
  let word = '';
  let foundWord = false;
  let startIndex = dayOfYear % shuffledWords.length;

  // Find first unused word starting from the calculated index
  for (let i = 0; i < shuffledWords.length; i++) {
    const currentIndex = (startIndex + i) % shuffledWords.length;
    const candidateWord = shuffledWords[currentIndex];

    if (!usedWords.includes(candidateWord)) {
      word = candidateWord;
      foundWord = true;
      break;
    }
  }

  // If all words have been used, reset the used words list
  if (!foundWord) {
    console.log('All words have been used, resetting used words list');
    usedWords = [];
    word = shuffledWords[startIndex]; // Use the word for today's date
    foundWord = true;
  }

  // Update used words list
  if (foundWord) {
    usedWords.push(word);
    try {
      fs.writeFileSync(usedWordsPath, JSON.stringify(usedWords, null, 2), 'utf8');
      console.log(`Selected word for ${today}: ${word}`);
    } catch (error) {
      console.error('Error writing usedWords.json:', error);
      // Continue even if we can't save the used words
    }
  } else {
    // Fallback word if something goes wrong
    console.error('Failed to select a word, using fallback');
    word = 'random';
  }

  res.json({ word });
});

app.post('/api/webhook', async (req, res) => {
  const { gameStatus, user } = req.body;
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;

  if (!webhookUrl) {
    return res.status(500).send('Webhook URL not configured');
  }

  const embed = {
    title: `Wordlee Game Over!`,
    description: `${user.username} just ${gameStatus} a game of Wordlee!`,
    color: gameStatus === 'won' ? 65280 : 16711680, // Green for win, red for loss
    thumbnail: {
      url: `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`,
    },
  };

  try {
    await axios.post(webhookUrl, { embeds: [embed] });
    res.status(200).send('Webhook sent successfully');
  } catch (error) {
    console.error('Error sending webhook:', error);
    res.status(500).send('Error sending webhook');
  }
});

app.post('/api/trigger-webhook', async (req, res) => {
  const { userId, gameStatus, user } = req.body;
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const gameStatesPath = './gameStates.json';
  let gameStates = [];
  try {
    const data = fs.readFileSync(gameStatesPath, 'utf8');
    gameStates = JSON.parse(data);
  } catch (error) {
    console.error('Error reading gameStates.json:', error);
    return res.status(500).send('Error retrieving game state');
  }

  const existingGameIndex = gameStates.findIndex(
    (game) => game.userId === userId && game.date === today
  );

  if (existingGameIndex !== -1) {
    gameStates[existingGameIndex].webhookTriggered = true;
    try {
      fs.writeFileSync(gameStatesPath, JSON.stringify(gameStates, null, 2), 'utf8');
      // Trigger Discord webhook
      const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
      if (!webhookUrl) {
        return res.status(500).send('Webhook URL not configured');
      }

      const embed = {
        title: `Wordlee Game Over!`,
        description: `${user.username} just ${gameStatus} a game of Wordlee!`,
        color: gameStatus === 'won' ? 65280 : 16711680, // Green for win, red for loss
        thumbnail: {
          url: `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`,
        },
      };

      try {
        await axios.post(webhookUrl, { embeds: [embed] });
        res.status(200).send('Webhook sent successfully');
      } catch (error) {
        console.error('Error sending webhook:', error);
        res.status(500).send('Error sending webhook');
      }
    } catch (error) {
      console.error('Error writing gameStates.json:', error);
      res.status(500).send('Error saving game state');
    }
  } else {
    res.status(404).send('No game state found for today');
  }
});

app.get('/api/game-state', (req, res) => {
  const { userId } = req.query;
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const gameStatesPath = './gameStates.json';
  let gameStates = [];
  try {
    const data = fs.readFileSync(gameStatesPath, 'utf8');
    gameStates = JSON.parse(data);
  } catch (error) {
    console.error('Error reading gameStates.json:', error);
    return res.status(500).send('Error retrieving game state');
  }

  const gameState = gameStates.find(
    (game) => game.userId === userId && game.date === today
  );

  if (gameState) {
    res.json(gameState);
  } else {
    res.status(404).send('No game state found for today');
  }
});

app.post('/api/save-game', (req, res) => {
  const { userId, solution, guesses, gameStatus } = req.body;
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const gameStatesPath = './gameStates.json';
  let gameStates = [];
  try {
    const data = fs.readFileSync(gameStatesPath, 'utf8');
    gameStates = JSON.parse(data);
  } catch (error) {
    console.error('Error reading gameStates.json:', error);
    gameStates = [];
  }

  // Remove existing game state for this user and date
  gameStates = gameStates.filter(game => !(game.userId === userId && game.date === today));

  // Add new game state
  const newGameState = {
    userId,
    date: today,
    solution,
    guesses,
    gameStatus,
    webhookTriggered: false,
    timestamp: new Date().toISOString()
  };

  gameStates.push(newGameState);

  try {
    fs.writeFileSync(gameStatesPath, JSON.stringify(gameStates, null, 2), 'utf8');
    res.status(200).send('Game state saved successfully');
  } catch (error) {
    console.error('Error writing gameStates.json:', error);
    res.status(500).send('Error saving game state');
  }
});

app.post('/api/validate-word', async (req, res) => {
  const { word } = req.body;
  
  // Basic validation
  if (!word || typeof word !== 'string') {
    return res.status(400).json({ valid: false, error: 'Invalid word format' });
  }
  
  if (word.length !== 6) {
    return res.json({ valid: false, error: 'Word must be exactly 6 letters' });
  }
  
  if (!/^[a-zA-Z]+$/.test(word)) {
    return res.json({ valid: false, error: 'Word must contain only letters' });
  }

  try {
    const response = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${word.toLowerCase()}`);
    if (response.status === 200) {
      res.json({ valid: true });
    } else {
      res.json({ valid: false });
    }
  } catch (error) {
    if (error.response && error.response.status === 404) {
      res.json({ valid: false });
    } else {
      console.error('Error validating word:', error);
      // Fallback to local validation if external API fails
      if (words.includes(word.toLowerCase())) {
        res.json({ valid: true });
      } else {
        res.status(500).json({ valid: false, error: 'Word validation service unavailable' });
      }
    }
  }
});

app.get('/', (req, res) => {
  res.send('Hello from the Wordlee server!');
});

app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
  console.log(`Word list loaded: ${validWords.length} valid words`);
  console.log(`Server started at ${new Date().toISOString()}`);
});