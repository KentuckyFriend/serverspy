// Server Spy External API - Node.js Server
// Deploy this to Vercel, Heroku, or your own server

const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS for Roblox
app.use(cors());
app.use(express.json());

// Cache to prevent excessive API calls
const presenceCache = new Map();
const CACHE_DURATION = 30000; // 30 seconds

// Roblox API endpoints
const PRESENCE_API = 'https://presence.roblox.com/v1/presence/users';
const GAMES_API = 'https://games.roblox.com/v1/games';

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'Server Spy API is running!',
    version: '1.0.0',
    endpoints: {
      track: '/api/track',
      batch: '/api/batch-track'
    }
  });
});

// Get user presence
async function getUserPresence(userId) {
  // Check cache first
  const cached = presenceCache.get(userId);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.data;
  }

  try {
    const response = await axios.post(PRESENCE_API, {
      userIds: [userId]
    });

    const presence = response.data.userPresences[0];
    const result = {
      userId: userId,
      isOnline: presence.userPresenceType === 2, // 2 = In Game
      presenceType: presence.userPresenceType,
      lastLocation: presence.lastLocation || 'Unknown',
      placeId: presence.placeId || null,
      gameId: presence.gameId || null,
      universeId: presence.universeId || null
    };

    // If in game, get game details
    if (result.isOnline && result.universeId) {
      try {
        const gameResponse = await axios.get(
          `${GAMES_API}?universeIds=${result.universeId}`
        );
        
        if (gameResponse.data.data && gameResponse.data.data.length > 0) {
          result.gameName = gameResponse.data.data[0].name;
        }
      } catch (error) {
        console.error('Error fetching game details:', error.message);
        result.gameName = 'Unknown Game';
      }
    }

    // Cache the result
    presenceCache.set(userId, {
      data: result,
      timestamp: Date.now()
    });

    return result;
  } catch (error) {
    console.error(`Error fetching presence for user ${userId}:`, error.message);
    throw error;
  }
}

// Single user tracking endpoint
app.get('/api/track', async (req, res) => {
  try {
    const userId = req.query.userId;

    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'Missing userId parameter'
      });
    }

    const presence = await getUserPresence(parseInt(userId));

    res.json({
      success: true,
      ...presence
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Batch tracking endpoint (multiple users at once)
app.post('/api/batch-track', async (req, res) => {
  try {
    const { userIds } = req.body;

    if (!userIds || !Array.isArray(userIds)) {
      return res.status(400).json({
        success: false,
        error: 'Missing or invalid userIds array'
      });
    }

    // Limit to 50 users per request to prevent abuse
    const limitedUserIds = userIds.slice(0, 50);

    const promises = limitedUserIds.map(userId => 
      getUserPresence(parseInt(userId))
        .catch(error => ({
          userId: userId,
          error: error.message
        }))
    );

    const results = await Promise.all(promises);

    res.json({
      success: true,
      count: results.length,
      users: results
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Clear cache endpoint (optional, for debugging)
app.post('/api/clear-cache', (req, res) => {
  presenceCache.clear();
  res.json({
    success: true,
    message: 'Cache cleared'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🕵️ Server Spy API running on port ${PORT}`);
  console.log(`📍 Test it at: http://localhost:${PORT}/api/track?userId=1`);
});

// Export for Vercel serverless
module.exports = app;
