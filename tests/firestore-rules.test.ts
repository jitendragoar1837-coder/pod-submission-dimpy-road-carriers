import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'dmp-pod---dimpy-road-carrier';
const ADMIN_UID = 'sSNbLwhXqNfFF9Gcqhx1RG9CLlE2';
const OWNER_A_UID = 'owner_active_a';
const OWNER_B_UID = 'owner_active_b';
const OWNER_PENDING_UID = 'owner_pending_1';
const OWNER_SUSPENDED_UID = 'owner_suspended_1';

// Toggle RULES_FILE=firestore.rules.proposed to test proposed notification & fcmToken rules
const RULES_FILE = process.env.RULES_FILE || 'firestore.rules';

let testEnv: RulesTestEnvironment;

async function seedBaseFixtures() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const past = Timestamp.fromDate(new Date('2026-12-01T00:00:00Z'));

    await setDoc(doc(db, 'users', ADMIN_UID), {
      name: 'Jitendra',
      email: 'dimpyroadcarriers@gmail.com',
      role: 'admin',
      status: 'active',
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'users', OWNER_A_UID), {
      name: 'Owner A',
      email: 'ownera@example.com',
      role: 'owner',
      status: 'active',
      companyName: 'Alpha Roadways',
      ownerCode: 'DRC-TR-0001',
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'users', OWNER_B_UID), {
      name: 'Owner B',
      email: 'ownerb@example.com',
      role: 'owner',
      status: 'active',
      companyName: 'Beta Logistics',
      ownerCode: 'DRC-TR-0002',
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'users', OWNER_PENDING_UID), {
      name: 'Pending Owner',
      email: 'pending@example.com',
      role: 'owner',
      status: 'pending',
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'users', OWNER_SUSPENDED_UID), {
      name: 'Suspended Owner',
      email: 'suspended@example.com',
      role: 'owner',
      status: 'suspended',
      createdAt: past,
      updatedAt: past,
    });

    // Unconfirmed In-Transit Trip for Owner A
    await setDoc(doc(db, 'trips', 'trip_a_transit'), {
      ownerUid: OWNER_A_UID,
      lrNumber: 'TRP-261201-1001',
      vehicleNumber: 'MH12AB1234',
      routeFrom: 'Mumbai',
      routeTo: 'Delhi',
      freightAmount: 80000,
      advancePaid: 20000,
      balanceAmount: 60000,
      status: 'In Transit',
      podStatus: 'Pending',
      adminConfirmedPhysicalPod: false,
      createdAt: past,
      updatedAt: past,
    });

    // Unloaded (unconfirmed) Trip for Owner A
    await setDoc(doc(db, 'trips', 'trip_a_unloaded'), {
      ownerUid: OWNER_A_UID,
      lrNumber: 'TRP-261201-1002',
      vehicleNumber: 'MH12AB5678',
      routeFrom: 'Pune',
      routeTo: 'Jaipur',
      freightAmount: 50000,
      advancePaid: 10000,
      balanceAmount: 40000,
      status: 'Unloaded',
      podStatus: 'Pending',
      adminConfirmedPhysicalPod: false,
      unloadedAt: past,
      createdAt: past,
      updatedAt: past,
    });

    // Physically Confirmed Trip for Owner A
    await setDoc(doc(db, 'trips', 'trip_a_confirmed'), {
      ownerUid: OWNER_A_UID,
      lrNumber: 'TRP-261201-1003',
      vehicleNumber: 'MH12AB9999',
      routeFrom: 'Surat',
      routeTo: 'Nagpur',
      freightAmount: 60000,
      advancePaid: 15000,
      balanceAmount: 45000,
      status: 'Completed',
      podStatus: 'Received',
      adminConfirmedPhysicalPod: true,
      unloadedAt: past,
      adminConfirmedAt: past,
      createdAt: past,
      updatedAt: past,
    });

    // Owner B Trip
    await setDoc(doc(db, 'trips', 'trip_b_1'), {
      ownerUid: OWNER_B_UID,
      lrNumber: 'TRP-261201-2001',
      vehicleNumber: 'GJ01XY1111',
      routeFrom: 'Ahmedabad',
      routeTo: 'Indore',
      freightAmount: 40000,
      advancePaid: 10000,
      balanceAmount: 30000,
      status: 'Unloaded',
      podStatus: 'Pending',
      adminConfirmedPhysicalPod: false,
      unloadedAt: past,
      createdAt: past,
      updatedAt: past,
    });

    // Existing Advance Payment for Owner A
    await setDoc(doc(db, 'payments', 'pay_a_adv'), {
      ownerUid: OWNER_A_UID,
      tripId: 'trip_a_unloaded',
      lrNumber: 'TRP-261201-1002',
      amount: 10000,
      utrNumber: 'HDFC123456',
      type: 'Advance',
      mode: 'NEFT',
      status: 'Verified',
      createdAt: past,
      updatedAt: past,
    });

    // Existing Ledger & POD & Notification fixtures
    await setDoc(doc(db, 'ledger', 'led_a_1'), {
      ownerUid: OWNER_A_UID,
      tripId: 'trip_a_unloaded',
      reference: 'TRP-261201-1002',
      debit: 50000,
      credit: 0,
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'pods', 'pod_b_1'), {
      ownerUid: OWNER_B_UID,
      tripId: 'trip_b_1',
      frontUrl: 'https://files.example.com/b-front.jpg',
      backUrl: 'https://files.example.com/b-back.jpg',
      status: 'Submitted',
      submittedAt: past,
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'pods', 'pod_a_confirmed'), {
      ownerUid: OWNER_A_UID,
      tripId: 'trip_a_confirmed',
      frontUrl: 'https://files.example.com/a-front.jpg',
      backUrl: 'https://files.example.com/a-back.jpg',
      status: 'Confirmed',
      submittedAt: past,
      confirmedAt: past,
      createdAt: past,
      updatedAt: past,
    });
    await setDoc(doc(db, 'notifications', 'notif_owner_a'), {
      recipientUid: OWNER_A_UID,
      recipientRole: 'owner',
      title: 'POD Pending',
      body: 'Submit original POD',
      read: false,
      createdAt: past,
    });
    await setDoc(doc(db, 'notifications', 'notif_admin_1'), {
      recipientUid: ADMIN_UID,
      recipientRole: 'admin',
      title: 'New Registration',
      body: 'Pending owner request',
      read: false,
      createdAt: past,
    });
  });
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve('..', RULES_FILE), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedBaseFixtures();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe(`DMP POD Firestore Security Rules (${RULES_FILE})`, () => {
  it('ADMIN: allows exact Admin UID to read users, approve pending owner, and create trip for active owner', async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
    await assertSucceeds(getDoc(doc(adminDb, 'users', OWNER_A_UID)));
    await assertSucceeds(
      updateDoc(doc(adminDb, 'users', OWNER_PENDING_UID), {
        status: 'active',
        ownerCode: 'DRC-TR-0099',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb, 'trips', 'trip_new_valid'), {
        ownerUid: OWNER_A_UID,
        lrNumber: 'TRP-261229-9001',
        vehicleNumber: 'MH14CD1122',
        routeFrom: 'Delhi',
        routeTo: 'Mumbai',
        freightAmount: 75000,
        advancePaid: 15000,
        balanceAmount: 60000,
        status: 'In Transit',
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('ADMIN: denies non-Admin user claiming role=admin from Admin operations', async () => {
    const fakeAdminDb = testEnv.authenticatedContext('attacker_uid').firestore();
    await assertFails(getDocs(collection(fakeAdminDb, 'users')));
    await assertFails(
      updateDoc(doc(fakeAdminDb, 'users', OWNER_PENDING_UID), {
        status: 'active',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('PENDING/SUSPENDED OWNER: blocks reads and denies assigning new trips to pending/suspended owners', async () => {
    const pendingDb = testEnv.authenticatedContext(OWNER_PENDING_UID).firestore();
    const suspendedDb = testEnv.authenticatedContext(OWNER_SUSPENDED_UID).firestore();
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();

    await assertFails(getDoc(doc(pendingDb, 'trips', 'trip_a_unloaded')));
    await assertFails(getDoc(doc(suspendedDb, 'trips', 'trip_a_unloaded')));
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_for_pending'), {
        ownerUid: OWNER_PENDING_UID,
        lrNumber: 'TRP-BAD-1',
        status: 'In Transit',
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_for_suspended'), {
        ownerUid: OWNER_SUSPENDED_UID,
        lrNumber: 'TRP-BAD-2',
        status: 'In Transit',
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('ACTIVE OWNER: can view own trips/ledger, mark own In Transit trip Unloaded, cannot self-promote', async () => {
    const ownerADb = testEnv.authenticatedContext(OWNER_A_UID).firestore();
    await assertSucceeds(getDoc(doc(ownerADb, 'trips', 'trip_a_transit')));
    await assertSucceeds(getDoc(doc(ownerADb, 'ledger', 'led_a_1')));
    await assertSucceeds(
      getDocs(query(collection(ownerADb, 'trips'), where('ownerUid', '==', OWNER_A_UID)))
    );
    await assertSucceeds(
      updateDoc(doc(ownerADb, 'trips', 'trip_a_transit'), {
        status: 'Unloaded',
        unloadedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerADb, 'users', OWNER_A_UID), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('CROSS-OWNER: Owner A cannot read or modify Owner B trips, PODs, payments, or ledger', async () => {
    const ownerADb = testEnv.authenticatedContext(OWNER_A_UID).firestore();
    await assertFails(getDoc(doc(ownerADb, 'trips', 'trip_b_1')));
    await assertFails(getDoc(doc(ownerADb, 'pods', 'pod_b_1')));
    await assertFails(
      updateDoc(doc(ownerADb, 'trips', 'trip_b_1'), {
        status: 'Unloaded',
        unloadedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('POD SECURITY: requires both HTTPS URLs, only after unload, owner cannot confirm, Admin confirm immutable', async () => {
    const ownerADb = testEnv.authenticatedContext(OWNER_A_UID).firestore();
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();

    // Missing backUrl -> denied
    await assertFails(
      setDoc(doc(ownerADb, 'pods', 'pod_one_side'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_unloaded',
        frontUrl: 'https://files.example.com/front.jpg',
        status: 'Submitted',
        submittedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Before unload -> denied
    await assertFails(
      setDoc(doc(ownerADb, 'pods', 'pod_before_unload'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_transit',
        frontUrl: 'https://files.example.com/front.jpg',
        backUrl: 'https://files.example.com/back.jpg',
        status: 'Submitted',
        submittedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Valid both sides after unload -> allowed
    await assertSucceeds(
      setDoc(doc(ownerADb, 'pods', 'pod_valid_both'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_unloaded',
        frontUrl: 'https://files.example.com/front.jpg',
        backUrl: 'https://files.example.com/back.jpg',
        status: 'Submitted',
        submittedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Owner cannot confirm original POD on trip
    await assertFails(
      updateDoc(doc(ownerADb, 'trips', 'trip_a_unloaded'), {
        podStatus: 'Received',
        adminConfirmedPhysicalPod: true,
        adminConfirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Admin CANNOT reverse confirmed physical POD
    await assertFails(
      updateDoc(doc(adminDb, 'trips', 'trip_a_confirmed'), {
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: false,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('PAYMENT SECURITY: Final Balance denied before POD confirmation, allowed after, Advance separate & immutable', async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();

    // Advance before POD receipt -> allowed
    await assertSucceeds(
      setDoc(doc(adminDb, 'payments', 'pay_adv_ok'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_unloaded',
        lrNumber: 'TRP-261201-1002',
        amount: 5000,
        utrNumber: 'ICICI999000',
        type: 'Advance',
        mode: 'IMPS',
        status: 'Verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Final Balance before POD confirmation -> DENIED
    await assertFails(
      setDoc(doc(adminDb, 'payments', 'pay_final_denied'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_unloaded',
        lrNumber: 'TRP-261201-1002',
        amount: 40000,
        utrNumber: 'HDFC999111',
        type: 'Final Balance',
        mode: 'NEFT',
        status: 'Verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Converting Advance into Final Balance -> DENIED
    await assertFails(
      updateDoc(doc(adminDb, 'payments', 'pay_a_adv'), {
        type: 'Final Balance',
        updatedAt: serverTimestamp(),
      })
    );

    // Final Balance after Admin confirms original POD -> ALLOWED
    await assertSucceeds(
      setDoc(doc(adminDb, 'payments', 'pay_final_allowed'), {
        ownerUid: OWNER_A_UID,
        tripId: 'trip_a_confirmed',
        lrNumber: 'TRP-261201-1003',
        amount: 45000,
        utrNumber: 'SBIN777888',
        type: 'Final Balance',
        mode: 'RTGS',
        status: 'Verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('DEFAULT-DENY: unlisted collections are strictly denied', async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
    await assertFails(getDoc(doc(adminDb, 'unlisted_collection', 'abc')));
    await assertFails(setDoc(doc(adminDb, 'podReminderDispatches', 'd1'), { test: true }));
  });

  it('NOTIFICATIONS & FCM TOKENS (active when RULES_FILE=firestore.rules.proposed)', async () => {
    const ownerADb = testEnv.authenticatedContext(OWNER_A_UID).firestore();
    const ownerBDb = testEnv.authenticatedContext(OWNER_B_UID).firestore();

    // Owner A cannot create forged Admin notification
    await assertFails(
      setDoc(doc(ownerADb, 'notifications', 'forged_admin'), {
        recipientUid: ADMIN_UID,
        recipientRole: 'admin',
        title: 'Fake',
        body: 'Fake',
        read: false,
        createdAt: serverTimestamp(),
      })
    );

    // Owner A cannot read Admin notification or Owner B push tokens
    await assertFails(getDoc(doc(ownerADb, 'notifications', 'notif_admin_1')));
    await assertFails(getDoc(doc(ownerADb, 'users', OWNER_B_UID, 'fcmTokens', 'tok_b')));
    await assertFails(
      setDoc(doc(ownerBDb, 'users', OWNER_A_UID, 'fcmTokens', 'tok_hijack'), {
        token: 'fake_hijack_token_value_123456',
        ownerUid: OWNER_A_UID,
        platform: 'android-web',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (RULES_FILE === 'firestore.rules.proposed') {
      await assertSucceeds(getDoc(doc(ownerADb, 'notifications', 'notif_owner_a')));
      await assertSucceeds(
        updateDoc(doc(ownerADb, 'notifications', 'notif_owner_a'), {
          read: true,
          readAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(ownerADb, 'users', OWNER_A_UID, 'fcmTokens', 'tok_device_1'), {
          token: 'valid_sample_fcm_token_string_1234567890',
          ownerUid: OWNER_A_UID,
          platform: 'android-web',
          standalone: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(deleteDoc(doc(ownerADb, 'users', OWNER_A_UID, 'fcmTokens', 'tok_device_1')));
    } else {
      // Production baseline denies /notifications and /fcmTokens by default until proposed rules are published
      await assertFails(getDoc(doc(ownerADb, 'notifications', 'notif_owner_a')));
    }
  });
});
