/**
 * DRC POD - Dimpy Road Carrier Hyderabad
 * Phase 5 Executable End-to-End Business Logic Test Suite (Zero Java Required)
 *
 * Tests all 11 required POD Reminder & Notification lifecycle scenarios directly
 * against functions/src/reminderLogic.ts (the exact pure module used by Cloud Functions v2).
 *
 * Run with:
 *   npx tsx tests/reminder-automation.test.ts
 */

import assert from 'node:assert/strict';
import {
  buildNewRegistrationNotification,
  buildNewTripNotification,
  buildPaymentRecordedNotification,
  buildPodReceivedNotification,
  buildReminderDispatchId,
  buildTripUnloadedNotification,
  calculateIstPendingDays,
  evaluateDailyReminderRun,
  getIstDateKey,
  INITIAL_ADMIN_UID,
  isPodPhysicallyConfirmedServer,
  shouldSendPodReminder,
  type TripRecord,
} from '../functions/src/reminderLogic';

interface TestCase {
  name: string;
  run: () => void;
}

const HOUR = 3_600_000;
const DAY = 86_400_000;

// Reference IST morning: 2027-01-20 09:00:00 IST (03:30:00 UTC)
const IST_DAY_0 = Date.parse('2027-01-10T03:30:00.000Z');
const IST_DAY_1 = IST_DAY_0 + 1 * DAY;
const IST_DAY_5 = IST_DAY_0 + 5 * DAY;
const IST_DAY_10 = IST_DAY_0 + 10 * DAY;
const IST_DAY_12 = IST_DAY_0 + 12 * DAY;

const BASE_TRIP: TripRecord = {
  id: 'trip_mh12_001',
  ownerUid: 'owner_balaji_001',
  lrNumber: 'TRP-270110-4821',
  vehicleNumber: 'MH12AB1234',
  routeFrom: 'Mumbai',
  routeTo: 'Nagpur',
  freightAmount: 45000,
  advancePaid: 20000,
  balanceAmount: 25000,
  status: 'In Transit',
  podStatus: 'Pending',
  adminConfirmedPhysicalPod: false,
  createdAt: IST_DAY_0 - 2 * HOUR,
};

const tests: TestCase[] = [
  {
    name: '1. Newly created trip (not unloaded) does NOT trigger POD reminders',
    run: () => {
      assert.equal(shouldSendPodReminder(BASE_TRIP), false);
      const run = evaluateDailyReminderRun({
        trips: [BASE_TRIP],
        nowMs: IST_DAY_5,
        existingDispatchIds: new Set(),
      });
      assert.equal(run.newDispatches.length, 0);
      assert.equal(run.skippedNotUnloadedCount, 1);
      assert.equal(run.adminDigest, null);
    },
  },
  {
    name: '2. New trip creation generates Owner notification with deep link',
    run: () => {
      const notif = buildNewTripNotification(BASE_TRIP);
      assert.equal(notif.recipientRole, 'owner');
      assert.equal(notif.recipientUid, BASE_TRIP.ownerUid);
      assert.equal(notif.category, 'trip_assigned');
      assert.match(notif.title, /MH12AB1234/);
      assert.match(notif.url, /nav=trips/);
      assert.match(notif.url, /tripId=trip_mh12_001/);
    },
  },
  {
    name: '3. Owner marking Truck Unloaded starts pending counter & notifies Admin',
    run: () => {
      const unloadedTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Unloaded',
        unloadedAt: { toMillis: () => IST_DAY_0 },
      };
      assert.equal(shouldSendPodReminder(unloadedTrip), true);
      assert.equal(calculateIstPendingDays(IST_DAY_0, IST_DAY_0 + 2 * HOUR), 0);
      assert.equal(calculateIstPendingDays(IST_DAY_0, IST_DAY_1), 1);

      const adminNotif = buildTripUnloadedNotification(unloadedTrip);
      assert.equal(adminNotif.recipientRole, 'admin');
      assert.equal(adminNotif.recipientUid, INITIAL_ADMIN_UID);
      assert.equal(adminNotif.category, 'trip_unloaded');
      assert.match(adminNotif.url, /nav=trip_details/);
    },
  },
  {
    name: '4. IST calendar day boundary calculates pending days accurately in Asia/Kolkata',
    run: () => {
      // Unloaded at 23:30 IST on Jan 10 (18:00 UTC)
      const unloadedLateIst = Date.parse('2027-01-10T18:00:00.000Z');
      // Scheduler runs at 09:00 IST on Jan 11 (03:30 UTC) — only 9.5 hours later, next IST day!
      const nextMorningIst = Date.parse('2027-01-11T03:30:00.000Z');
      assert.equal(getIstDateKey(unloadedLateIst), '2027-01-10');
      assert.equal(getIstDateKey(nextMorningIst), '2027-01-11');
      assert.equal(calculateIstPendingDays(unloadedLateIst, nextMorningIst), 1);
    },
  },
  {
    name: '5. Daily reminder fires once per IST day & is idempotent on retries',
    run: () => {
      const unloadedTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Unloaded',
        unloadedAt: IST_DAY_0,
      };
      const firstRun = evaluateDailyReminderRun({
        trips: [unloadedTrip],
        nowMs: IST_DAY_1,
        existingDispatchIds: new Set(),
      });
      assert.equal(firstRun.newDispatches.length, 1);
      assert.equal(firstRun.newDispatches[0].isUrgent, false);
      assert.equal(firstRun.newDispatches[0].pendingDays, 1);
      assert.equal(firstRun.newDispatches[0].notification.category, 'pod_daily');
      assert.equal(firstRun.newDispatches[0].notification.severity, 'warning');
      assert.ok(firstRun.adminDigest);

      // Re-run on the SAME IST day (simulating retry or parallel scheduler invocation)
      const dispatched = new Set([firstRun.newDispatches[0].dispatchId]);
      const retryRun = evaluateDailyReminderRun({
        trips: [unloadedTrip],
        nowMs: IST_DAY_1 + 3 * HOUR,
        existingDispatchIds: dispatched,
      });
      assert.equal(retryRun.newDispatches.length, 0);
      assert.equal(retryRun.skippedAlreadyDispatchedCount, 1);

      // Dispatch key must be deterministic per trip+date
      assert.equal(
        buildReminderDispatchId(unloadedTrip.id, '2027-01-11'),
        firstRun.newDispatches[0].dispatchId
      );
    },
  },
  {
    name: '6. Uploading digital POD (front & back) does NOT stop daily reminders',
    run: () => {
      const uploadedTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Unloaded',
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: false,
        unloadedAt: IST_DAY_0,
        digitalPodSubmitted: true,
      };
      assert.equal(shouldSendPodReminder(uploadedTrip), true);
      const run = evaluateDailyReminderRun({
        trips: [uploadedTrip],
        nowMs: IST_DAY_5,
        existingDispatchIds: new Set(),
      });
      assert.equal(run.newDispatches.length, 1);
      assert.equal(run.newDispatches[0].pendingDays, 5);
    },
  },
  {
    name: '7. Entering Courier / Docket (In Courier) does NOT stop daily reminders',
    run: () => {
      const courierTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Unloaded',
        podStatus: 'In Courier',
        adminConfirmedPhysicalPod: false,
        unloadedAt: IST_DAY_0,
        courierDocketNumber: 'DTDC-998877',
      };
      assert.equal(shouldSendPodReminder(courierTrip), true);
      const run = evaluateDailyReminderRun({
        trips: [courierTrip],
        nowMs: IST_DAY_5,
        existingDispatchIds: new Set(),
      });
      assert.equal(run.newDispatches.length, 1);
    },
  },
  {
    name: '8. After 10+ days without physical receipt, reminder escalates to POD PENDING – URGENT',
    run: () => {
      const overdueTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Unloaded',
        podStatus: 'In Courier',
        adminConfirmedPhysicalPod: false,
        unloadedAt: IST_DAY_0,
      };
      const run10 = evaluateDailyReminderRun({
        trips: [overdueTrip],
        nowMs: IST_DAY_10,
        existingDispatchIds: new Set(),
      });
      assert.equal(run10.newDispatches.length, 1);
      assert.equal(run10.newDispatches[0].isUrgent, true);
      assert.equal(run10.newDispatches[0].notification.severity, 'alert');
      assert.equal(run10.newDispatches[0].notification.category, 'pod_urgent');
      assert.match(run10.newDispatches[0].notification.title, /POD PENDING – URGENT/);
      assert.ok(run10.adminDigest);
      assert.match(run10.adminDigest!.title, /POD PENDING – URGENT/);
      assert.equal(run10.adminDigest!.severity, 'alert');
    },
  },
  {
    name: '9. Partial/spoofed confirmation flag without timestamp or podStatus=Received does NOT stop reminders',
    run: () => {
      const missingTimestamp: TripRecord = {
        ...BASE_TRIP,
        status: 'Completed',
        podStatus: 'Received',
        adminConfirmedPhysicalPod: true,
        unloadedAt: IST_DAY_0,
        // Missing adminConfirmedAt!
      };
      assert.equal(isPodPhysicallyConfirmedServer(missingTimestamp), false);
      assert.equal(shouldSendPodReminder(missingTimestamp), true);

      const statusMismatch: TripRecord = {
        ...BASE_TRIP,
        status: 'Completed',
        podStatus: 'Pending',
        adminConfirmedPhysicalPod: true,
        adminConfirmedAt: IST_DAY_10,
        unloadedAt: IST_DAY_0,
      };
      assert.equal(isPodPhysicallyConfirmedServer(statusMismatch), false);
      assert.equal(shouldSendPodReminder(statusMismatch), true);
    },
  },
  {
    name: '10. Admin confirming original physical POD receipt permanently excludes trip & notifies Owner',
    run: () => {
      const confirmedTrip: TripRecord = {
        ...BASE_TRIP,
        status: 'Completed',
        podStatus: 'Received',
        adminConfirmedPhysicalPod: true,
        unloadedAt: IST_DAY_0,
        adminConfirmedAt: IST_DAY_10,
      };
      assert.equal(isPodPhysicallyConfirmedServer(confirmedTrip), true);
      assert.equal(shouldSendPodReminder(confirmedTrip), false);

      const runAfter = evaluateDailyReminderRun({
        trips: [confirmedTrip],
        nowMs: IST_DAY_12,
        existingDispatchIds: new Set(),
      });
      assert.equal(runAfter.newDispatches.length, 0);
      assert.equal(runAfter.skippedConfirmedCount, 1);
      assert.equal(runAfter.adminDigest, null);

      const notif = buildPodReceivedNotification(confirmedTrip);
      assert.equal(notif.recipientRole, 'owner');
      assert.equal(notif.category, 'pod_received');
      assert.equal(notif.severity, 'success');
      assert.match(notif.url, /nav=payments/);
    },
  },
  {
    name: '11. Payment & UTR recorded + pending Owner registration produce accurate notifications',
    run: () => {
      const payNotif = buildPaymentRecordedNotification({
        id: 'pay_001',
        ownerUid: BASE_TRIP.ownerUid,
        tripId: BASE_TRIP.id,
        lrNumber: BASE_TRIP.lrNumber,
        amount: 25000,
        utrNumber: 'SBIN270200123456',
        type: 'Final Balance',
        mode: 'RTGS',
        status: 'Verified',
      });
      assert.equal(payNotif.recipientRole, 'owner');
      assert.equal(payNotif.recipientUid, BASE_TRIP.ownerUid);
      assert.equal(payNotif.category, 'payment');
      assert.match(payNotif.title, /Final Balance/);
      assert.match(payNotif.body, /SBIN270200123456/);
      assert.match(payNotif.url, /nav=payments/);

      const regNotif = buildNewRegistrationNotification({
        uid: 'owner_new_999',
        companyName: 'Shree Ganesh Transport',
        email: 'ganesh@example.com',
        role: 'owner',
        status: 'pending',
      });
      assert.equal(regNotif.recipientRole, 'admin');
      assert.equal(regNotif.recipientUid, INITIAL_ADMIN_UID);
      assert.equal(regNotif.category, 'registration');
      assert.match(regNotif.title, /Shree Ganesh Transport/);
      assert.match(regNotif.url, /nav=owners/);
    },
  },
];

let passed = 0;
let failed = 0;

for (const tc of tests) {
  try {
    tc.run();
    passed += 1;
    console.log(`PASS  ${tc.name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${tc.name}`);
    console.error(err);
  }
}

console.log(`\nSummary: ${passed}/${tests.length} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
