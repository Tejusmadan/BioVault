// BioVault Background Service Worker
const API_BASE_URL = 'http://localhost:3001';

// Listen for messages from content script and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'saveCredentials') {
    handleSaveCredentials(request.data, sendResponse);
    return true;
  } else if (request.action === 'getCredentials') {
    handleGetCredentials(request.domain, sendResponse);
    return true;
  } else if (request.action === 'login') {
    handleLogin(request.data, sendResponse);
    return true;
  } else if (request.action === 'logout') {
    handleLogout(sendResponse);
    return true;
  } else if (request.action === 'getAllPasswords') {
    handleGetAllPasswords(sendResponse);
    return true;
  } else if (request.action === 'checkAuth') {
    handleCheckAuth(sendResponse);
    return true;
  } else if (request.action === 'deletePassword') {
    handleDeletePassword(request.id, sendResponse);
    return true;
  } else if (request.action === 'requestBiometricAuth') {
    handleBiometricAuth(request.domain, sendResponse);
    return true;
  }
});

// Handle saving credentials to backend
async function handleSaveCredentials(data, sendResponse) {
  try {
    const token = await getAuthToken();
    if (!token) {
      sendResponse({ success: false, error: 'Not authenticated' });
      return;
    }

    const response = await fetch(`${API_BASE_URL}/api/passwords`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        domain: data.domain,
        username: data.username,
        password: data.password,
        website: data.website
      })
    });

    const result = await response.json();

    if (response.ok) {
      // Also save to local storage for quick access
      await saveToLocalStorage(data);
      sendResponse({ success: true, data: result });
    } else {
      sendResponse({ success: false, error: result.error || 'Failed to save credentials' });
    }
  } catch (error) {
    console.error('Error saving credentials:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle retrieving credentials for a domain
async function handleGetCredentials(domain, sendResponse) {
  try {
    const token = await getAuthToken();
    if (!token) {
      sendResponse({ success: false, error: 'Not authenticated' });
      return;
    }

    // First check local storage
    const localCreds = await getFromLocalStorage(domain);
    if (localCreds && localCreds.length > 0) {
      sendResponse({ success: true, credentials: localCreds });
      return;
    }

    // If not in local storage, fetch from backend
    const response = await fetch(`${API_BASE_URL}/api/passwords?domain=${encodeURIComponent(domain)}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (response.ok) {
      const data = await response.json();
      // Cache in local storage
      if (data.passwords && data.passwords.length > 0) {
        await saveToLocalStorage({ domain, credentials: data.passwords });
      }
      sendResponse({ success: true, credentials: data.passwords || [] });
    } else {
      sendResponse({ success: false, error: 'Failed to retrieve credentials' });
    }
  } catch (error) {
    console.error('Error getting credentials:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle user login
async function handleLogin(credentials, sendResponse) {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: credentials.email,
        password: credentials.password
      })
    });

    const data = await response.json();

    if (response.ok) {
      // Store auth token
      await chrome.storage.local.set({
        authToken: data.token,
        user: data.user,
        loginTime: Date.now()
      });
      sendResponse({ success: true, user: data.user });
    } else {
      sendResponse({ success: false, error: data.error || 'Login failed' });
    }
  } catch (error) {
    console.error('Error during login:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle user logout
async function handleLogout(sendResponse) {
  try {
    await chrome.storage.local.clear();
    sendResponse({ success: true });
  } catch (error) {
    console.error('Error during logout:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle getting all passwords
async function handleGetAllPasswords(sendResponse) {
  try {
    const token = await getAuthToken();
    if (!token) {
      sendResponse({ success: false, error: 'Not authenticated' });
      return;
    }

    const response = await fetch(`${API_BASE_URL}/api/passwords`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (response.ok) {
      const data = await response.json();
      sendResponse({ success: true, passwords: data.passwords || [] });
    } else {
      sendResponse({ success: false, error: 'Failed to retrieve passwords' });
    }
  } catch (error) {
    console.error('Error getting all passwords:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle checking authentication status
async function handleCheckAuth(sendResponse) {
  try {
    const result = await chrome.storage.local.get(['authToken', 'user', 'loginTime']);

    if (result.authToken && result.user) {
      // Check if token is still valid (24 hours)
      const isExpired = result.loginTime && (Date.now() - result.loginTime > 24 * 60 * 60 * 1000);

      if (isExpired) {
        await chrome.storage.local.clear();
        sendResponse({ authenticated: false });
      } else {
        sendResponse({ authenticated: true, user: result.user });
      }
    } else {
      sendResponse({ authenticated: false });
    }
  } catch (error) {
    console.error('Error checking auth:', error);
    sendResponse({ authenticated: false, error: error.message });
  }
}

// Handle deleting a password
async function handleDeletePassword(id, sendResponse) {
  try {
    const token = await getAuthToken();
    if (!token) {
      sendResponse({ success: false, error: 'Not authenticated' });
      return;
    }

    const response = await fetch(`${API_BASE_URL}/api/passwords/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (response.ok) {
      sendResponse({ success: true });
    } else {
      const data = await response.json();
      sendResponse({ success: false, error: data.error || 'Failed to delete password' });
    }
  } catch (error) {
    console.error('Error deleting password:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Handle biometric authentication request
async function handleBiometricAuth(domain, sendResponse) {
  try {
    const token = await getAuthToken();
    if (!token) {
      sendResponse({ success: false, error: 'Not authenticated' });
      return;
    }

    // Request biometric authentication from backend
    const response = await fetch(`${API_BASE_URL}/api/auth/biometric/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ domain })
    });

    const data = await response.json();

    if (response.ok) {
      sendResponse({ success: true, data: data });
    } else {
      sendResponse({ success: false, error: data.error || 'Biometric auth failed' });
    }
  } catch (error) {
    console.error('Error during biometric auth:', error);
    sendResponse({ success: false, error: error.message });
  }
}

// Helper function to get auth token
async function getAuthToken() {
  const result = await chrome.storage.local.get(['authToken']);
  return result.authToken || null;
}

// Helper function to save to local storage
async function saveToLocalStorage(data) {
  try {
    const key = `credentials_${data.domain}`;
    const existing = await chrome.storage.local.get([key]);
    let credentials = existing[key] || [];

    // Add new credential if it doesn't exist
    const exists = credentials.some(c => c.username === data.username);
    if (!exists) {
      credentials.push({
        username: data.username,
        password: data.password,
        website: data.website
      });
      await chrome.storage.local.set({ [key]: credentials });
    }
  } catch (error) {
    console.error('Error saving to local storage:', error);
  }
}

// Helper function to get from local storage
async function getFromLocalStorage(domain) {
  try {
    const key = `credentials_${domain}`;
    const result = await chrome.storage.local.get([key]);
    return result[key] || [];
  } catch (error) {
    console.error('Error getting from local storage:', error);
    return [];
  }
}

// Listen for tab updates to inject content script
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url && !tab.url.startsWith('chrome://')) {
    chrome.tabs.sendMessage(tabId, { action: 'scanForForms' }).catch(() => {
      // Content script might not be loaded yet, ignore error
    });
  }
});

console.log('BioVault background service worker initialized');
