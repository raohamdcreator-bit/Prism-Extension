// ============================================================
// PRISM FIREBASE CLOUD FUNCTIONS
// Serverless API endpoints
// ============================================================

const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Initialize Firebase Admin
admin.initializeApp();
const db = admin.firestore();

// ============================================================
// HELPER FUNCTIONS
// ============================================================

// Verify authentication middleware
const verifyAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'No authorization token provided'
      });
    }
    
    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await admin.auth().verifyIdToken(token);
    
    req.user = {
      uid: decodedToken.uid,
      email: decodedToken.email
    };
    
    next();
  } catch (error) {
    console.error('Auth error:', error);
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Invalid token'
    });
  }
};

// CORS middleware
const cors = require('cors')({
  origin: true,
  credentials: true
});

// ============================================================
// SYNC ENDPOINT
// POST /sync - Sync events and analytics from extension
// ============================================================
exports.sync = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    // Only allow POST
    if (req.method !== 'POST') {
      return res.status(405).json({
        success: false,
        error: 'METHOD_NOT_ALLOWED'
      });
    }
    
    try {
      // Verify auth
      await verifyAuth(req, res, async () => {
        const { events, analytics } = req.body;
        const userId = req.user.uid;
        
        const batch = db.batch();
        let syncedCount = 0;
        
        // Add events to Firestore
        if (Array.isArray(events)) {
          for (const event of events) {
            const eventRef = db.collection('events').doc();
            batch.set(eventRef, {
              ...event,
              userId,
              timestamp: admin.firestore.Timestamp.fromMillis(event.timestamp),
              createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
            syncedCount++;
          }
        }
        
        // Update analytics snapshot
        if (analytics) {
          const analyticsRef = db.collection('analytics').doc(userId);
          batch.set(analyticsRef, {
            ...analytics,
            userId,
            lastUpdated: admin.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
        }
        
        // Log sync
        const syncLogRef = db.collection('syncLog').doc();
        batch.set(syncLogRef, {
          userId,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          eventsSynced: syncedCount,
          status: 'success'
        });
        
        // Check for alerts
        if (analytics?.aiDependency?.score >= 80) {
          // Get student's classes
          const enrollments = await db.collection('classes')
            .where('students', 'array-contains', userId)
            .get();
          
          // Create alerts
          for (const doc of enrollments.docs) {
            const alertRef = db.collection('alerts').doc();
            batch.set(alertRef, {
              classId: doc.id,
              studentId: userId,
              type: 'high_ai_dependency',
              severity: 'high',
              message: `Student showing very high AI dependency (${analytics.aiDependency.score}%)`,
              isRead: false,
              createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
          }
        }
        
        // Commit batch
        await batch.commit();
        
        console.log(`✅ Synced ${syncedCount} events for user ${userId}`);
        
        res.json({
          success: true,
          synced: {
            events: syncedCount,
            analyticsUpdated: !!analytics
          },
          serverTimestamp: Date.now()
        });
      });
      
    } catch (error) {
      console.error('Sync error:', error);
      res.status(500).json({
        success: false,
        error: 'SYNC_FAILED',
        message: error.message
      });
    }
  });
});

// ============================================================
// GET ANALYTICS
// GET /analytics - Get analytics for current user
// ============================================================
exports.getAnalytics = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'GET') {
      return res.status(405).json({
        success: false,
        error: 'METHOD_NOT_ALLOWED'
      });
    }
    
    try {
      await verifyAuth(req, res, async () => {
        const userId = req.user.uid;
        const timeRange = req.query.timeRange || '7d';
        
        // Get analytics snapshot
        const analyticsDoc = await db.collection('analytics').doc(userId).get();
        
        if (!analyticsDoc.exists) {
          return res.json({
            success: true,
            data: {
              message: 'No analytics data yet',
              userId
            }
          });
        }
        
        // Get recent events for weekly report
        const daysAgo = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - daysAgo);
        
        const eventsSnapshot = await db.collection('events')
          .where('userId', '==', userId)
          .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(cutoffDate))
          .orderBy('timestamp', 'desc')
          .limit(1000)
          .get();
        
        const events = eventsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        
        // Calculate stats
        const totalPrompts = events.filter(e => e.type === 'PROMPT_CAPTURED').length;
        const totalErrors = events.filter(e => 
          e.type === 'ERROR_DETECTED' || e.type === 'CONSOLE_ERROR'
        ).length;
        
        res.json({
          success: true,
          data: {
            analytics: analyticsDoc.data(),
            weeklyReport: {
              totalPrompts,
              totalErrors,
              timeRange
            }
          }
        });
      });
      
    } catch (error) {
      console.error('Get analytics error:', error);
      res.status(500).json({
        success: false,
        error: 'FETCH_FAILED',
        message: error.message
      });
    }
  });
});

// ============================================================
// USER PROFILE
// GET /user - Get current user profile
// ============================================================
exports.getUser = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'GET') {
      return res.status(405).json({
        success: false,
        error: 'METHOD_NOT_ALLOWED'
      });
    }
    
    try {
      await verifyAuth(req, res, async () => {
        const userId = req.user.uid;
        
        const userDoc = await db.collection('users').doc(userId).get();
        
        if (!userDoc.exists) {
          return res.status(404).json({
            success: false,
            error: 'USER_NOT_FOUND'
          });
        }
        
        res.json({
          success: true,
          data: {
            user: userDoc.data()
          }
        });
      });
      
    } catch (error) {
      console.error('Get user error:', error);
      res.status(500).json({
        success: false,
        error: 'FETCH_FAILED',
        message: error.message
      });
    }
  });
});

// ============================================================
// INSTRUCTOR: GET CLASS ANALYTICS
// GET /instructor/class/:classId - Get class analytics
// ============================================================
exports.getClassAnalytics = functions.https.onRequest((req, res) => {
  cors(req, res, async () => {
    if (req.method !== 'GET') {
      return res.status(405).json({
        success: false,
        error: 'METHOD_NOT_ALLOWED'
      });
    }
    
    try {
      await verifyAuth(req, res, async () => {
        const classId = req.query.classId;
        
        if (!classId) {
          return res.status(400).json({
            success: false,
            error: 'MISSING_CLASS_ID'
          });
        }
        
        // Verify user is instructor
        const userDoc = await db.collection('users').doc(req.user.uid).get();
        if (!userDoc.exists || userDoc.data().role !== 'instructor') {
          return res.status(403).json({
            success: false,
            error: 'FORBIDDEN',
            message: 'Only instructors can access class analytics'
          });
        }
        
        // Get class
        const classDoc = await db.collection('classes').doc(classId).get();
        
        if (!classDoc.exists) {
          return res.status(404).json({
            success: false,
            error: 'CLASS_NOT_FOUND'
          });
        }
        
        const classData = classDoc.data();
        
        // Verify instructor owns this class
        if (classData.instructorId !== req.user.uid) {
          return res.status(403).json({
            success: false,
            error: 'FORBIDDEN',
            message: 'You do not have access to this class'
          });
        }
        
        // Get students in class
        const studentIds = classData.students || [];
        
        // Get analytics for all students
        const studentAnalytics = [];
        for (const studentId of studentIds) {
          const analyticsDoc = await db.collection('analytics').doc(studentId).get();
          const userDoc = await db.collection('users').doc(studentId).get();
          
          if (analyticsDoc.exists && userDoc.exists) {
            studentAnalytics.push({
              userId: studentId,
              name: userDoc.data().fullName,
              email: userDoc.data().email,
              analytics: analyticsDoc.data()
            });
          }
        }
        
        // Calculate class averages
        const avgAIDependency = studentAnalytics.reduce((sum, s) => 
          sum + (s.analytics.aiDependency?.score || 0), 0) / studentAnalytics.length || 0;
        
        const avgSkillStability = studentAnalytics.reduce((sum, s) => 
          sum + (s.analytics.skillStability?.score || 0), 0) / studentAnalytics.length || 0;
        
        res.json({
          success: true,
          data: {
            class: classData,
            studentCount: studentIds.length,
            classAverages: {
              aiDependencyScore: Math.round(avgAIDependency),
              skillStabilityScore: Math.round(avgSkillStability)
            },
            students: studentAnalytics
          }
        });
      });
      
    } catch (error) {
      console.error('Get class analytics error:', error);
      res.status(500).json({
        success: false,
        error: 'FETCH_FAILED',
        message: error.message
      });
    }
  });
});

// ============================================================
// CREATE USER PROFILE (Called by Firebase Auth trigger)
// ============================================================
exports.createUserProfile = functions.auth.user().onCreate(async (user) => {
  try {
    await db.collection('users').doc(user.uid).set({
      uid: user.uid,
      email: user.email,
      fullName: user.displayName || 'New User',
      role: 'student', // Default role
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      preferences: {}
    });
    
    console.log(`✅ Created profile for user: ${user.email}`);
  } catch (error) {
    console.error('Error creating user profile:', error);
  }
});

// ============================================================
// WEEKLY REPORT GENERATION (Scheduled)
// Runs every Sunday at midnight
// ============================================================
exports.generateWeeklyReports = functions.pubsub
  .schedule('0 0 * * 0')
  .timeZone('America/New_York')
  .onRun(async (context) => {
    console.log('🔄 Starting weekly report generation...');
    
    try {
      // Get all students
      const usersSnapshot = await db.collection('users')
        .where('role', '==', 'student')
        .get();
      
      const batch = db.batch();
      
      for (const doc of usersSnapshot.docs) {
        const userId = doc.id;
        
        // Get analytics
        const analyticsDoc = await db.collection('analytics').doc(userId).get();
        
        if (!analyticsDoc.exists) continue;
        
        const analytics = analyticsDoc.data();
        
        // Get events from last week
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        
        const eventsSnapshot = await db.collection('events')
          .where('userId', '==', userId)
          .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(weekAgo))
          .get();
        
        const totalPrompts = eventsSnapshot.docs.filter(d => 
          d.data().type === 'PROMPT_CAPTURED'
        ).length;
        
        // Create report
        const reportRef = db.collection('reports').doc();
        batch.set(reportRef, {
          userId,
          weekStart: admin.firestore.Timestamp.fromDate(weekAgo),
          weekEnd: admin.firestore.Timestamp.now(),
          analytics,
          stats: {
            totalPrompts,
            totalEvents: eventsSnapshot.size
          },
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }
      
      await batch.commit();
      console.log(`✅ Generated ${usersSnapshot.size} weekly reports`);
      
    } catch (error) {
      console.error('Weekly report generation error:', error);
    }
  });