import bcrypt from "bcryptjs";
import { PaymentMode, PrismaClient, SharingType, UserRole } from "@prisma/client";
import { allocateEvenlyPaise } from "../src/utils/money";

const prisma = new PrismaClient();

const PREDEFINED_CATEGORIES = [
  {
    name: "Food & Beverages",
    slug: "food-beverages",
    icon: "Utensils",
    color: "#15803d",
    sortOrder: 1,
    subcategories: [
      "Breakfast",
      "Lunch",
      "Dinner",
      "Snacks",
      "Tea / Coffee",
      "Juice / Beverages",
      "Ice Cream",
      "Restaurant",
      "Groceries",
      "Water Bottles",
    ],
  },
  {
    name: "Transportation",
    slug: "transportation",
    icon: "Car",
    color: "#0369a1",
    sortOrder: 2,
    subcategories: [
      "Petrol",
      "Diesel",
      "Fuel",
      "Toll",
      "Parking",
      "Taxi / Cab",
      "Auto",
      "Bus",
      "Train",
      "Flight",
      "Tempo",
      "Car Rental",
      "Vehicle Repair",
    ],
  },
  {
    name: "Accommodation",
    slug: "accommodation",
    icon: "Hotel",
    color: "#7c3aed",
    sortOrder: 3,
    subcategories: [
      "Hotel",
      "Resort",
      "Homestay",
      "Room Booking",
      "Extra Bed",
      "Early Check-in",
      "Late Checkout",
      "Room Service",
    ],
  },
  {
    name: "Sightseeing & Activities",
    slug: "sightseeing-activities",
    icon: "Camera",
    color: "#d97706",
    sortOrder: 4,
    subcategories: [
      "Entry Tickets",
      "Temple Donations",
      "Boating",
      "Safari",
      "Museum",
      "Viewpoints",
      "Adventure Activities",
      "Guide Charges",
      "Photography",
    ],
  },
  {
    name: "Shopping",
    slug: "shopping",
    icon: "ShoppingBag",
    color: "#db2777",
    sortOrder: 5,
    subcategories: [
      "Clothes",
      "Souvenirs",
      "Tea / Coffee Products",
      "Chocolates",
      "Spices",
      "Local Products",
      "Gifts",
      "Other Shopping",
    ],
  },
  {
    name: "Medical & Emergency",
    slug: "medical-emergency",
    icon: "HeartPulse",
    color: "#dc2626",
    sortOrder: 6,
    subcategories: [
      "Medicines",
      "Doctor Consultation",
      "First Aid",
      "Emergency",
      "Medical Supplies",
    ],
  },
  {
    name: "Miscellaneous",
    slug: "miscellaneous",
    icon: "MoreHorizontal",
    color: "#475569",
    sortOrder: 7,
    subcategories: [
      "Laundry",
      "Mobile Recharge",
      "Tips",
      "Washroom Charges",
      "Drinking Water",
      "Unexpected Expenses",
      "Other",
    ],
  },
];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

async function clearDatabase() {
  await prisma.receipt.deleteMany();
  await prisma.expenseSplit.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.budget.deleteMany();
  await prisma.user.deleteMany();
  await prisma.member.deleteMany();
  await prisma.family.deleteMany();
  await prisma.tripDay.deleteMany();
  await prisma.destination.deleteMany();
  await prisma.subcategory.deleteMany();
  await prisma.category.deleteMany();
  await prisma.trip.deleteMany();
}

function hotelRoomSplits(
  amountPaise: number,
  jdMembers: Array<{ id: string; familyId: string }>,
  klMembers: Array<{ id: string; familyId: string }>,
  asMembers: Array<{ id: string; familyId: string }>
) {
  if (amountPaise % 4 !== 0) {
    throw new Error(`Hotel amount ${amountPaise} paise cannot be split across 4 rooms`);
  }
  const perRoom = amountPaise / 4;
  const jdShare = perRoom * 2;
  const familyAlloc = [
    { members: jdMembers, total: jdShare },
    { members: klMembers, total: perRoom },
    { members: asMembers, total: perRoom },
  ];

  return familyAlloc.flatMap(({ members, total }) => {
    const allocations = allocateEvenlyPaise(total, members.length);
    return members.map((member, idx) => ({
      memberId: member.id,
      familyId: member.familyId,
      allocatedAmountPaise: allocations[idx],
    }));
  });
}

async function main() {
  console.log("Resetting TripLedger database and loading current trip data...");
  await clearDatabase();

  const trip = await prisma.trip.create({
    data: {
      name: "Family South India Trip 2026–27",
      tagline: "Every Rupee. Every Journey. Accounted For.",
      startDate: new Date("2026-12-25T00:00:00.000Z"),
      endDate: new Date("2027-01-04T00:00:00.000Z"),
      currency: "INR",
      totalBudgetPaise: rupeesToPaise(388539),
      isActive: true,
    },
  });

  const tirupati = await prisma.destination.create({
    data: {
      tripId: trip.id,
      name: "Tirupati",
      arrivalDate: new Date("2026-12-25T00:00:00.000Z"),
      departureDate: new Date("2026-12-26T00:00:00.000Z"),
      sortOrder: 1,
      hotelName: "Tirupati Hotel",
      notes: "Tirupati hotel booking ₹16,000; advance ₹2,000 paid on 06 Dec, remaining ₹14,000",
    },
  });

  const mysore = await prisma.destination.create({
    data: {
      tripId: trip.id,
      name: "Mysore",
      arrivalDate: new Date("2026-12-27T00:00:00.000Z"),
      departureDate: new Date("2026-12-28T00:00:00.000Z"),
      sortOrder: 2,
    },
  });

  const ooty = await prisma.destination.create({
    data: {
      tripId: trip.id,
      name: "Ooty",
      arrivalDate: new Date("2026-12-29T00:00:00.000Z"),
      departureDate: new Date("2026-12-30T00:00:00.000Z"),
      sortOrder: 3,
      hotelName: "Ooty Hotel",
      notes: "Ooty hotel ₹32,988 paid in full on 21 Nov",
    },
  });

  const coorg = await prisma.destination.create({
    data: {
      tripId: trip.id,
      name: "Coorg",
      arrivalDate: new Date("2026-12-31T00:00:00.000Z"),
      departureDate: new Date("2027-01-01T00:00:00.000Z"),
      sortOrder: 4,
    },
  });

  const coimbatore = await prisma.destination.create({
    data: {
      tripId: trip.id,
      name: "Coimbatore",
      arrivalDate: new Date("2027-01-02T00:00:00.000Z"),
      departureDate: new Date("2027-01-04T00:00:00.000Z"),
      sortOrder: 5,
    },
  });

  const dayConfigs = [
    { date: "2026-12-25", destinationId: tirupati.id, notes: "Trip start — Tirupati" },
    { date: "2026-12-26", destinationId: tirupati.id, notes: "Tirupati" },
    { date: "2026-12-27", destinationId: mysore.id, notes: "Mysore" },
    { date: "2026-12-28", destinationId: mysore.id, notes: "Mysore" },
    { date: "2026-12-29", destinationId: ooty.id, notes: "Ooty" },
    { date: "2026-12-30", destinationId: ooty.id, notes: "Ooty" },
    { date: "2026-12-31", destinationId: coorg.id, notes: "Coorg" },
    { date: "2027-01-01", destinationId: coorg.id, notes: "Coorg" },
    { date: "2027-01-02", destinationId: coimbatore.id, notes: "Coimbatore" },
    { date: "2027-01-03", destinationId: coimbatore.id, notes: "Coimbatore" },
    { date: "2027-01-04", destinationId: coimbatore.id, notes: "Return" },
  ];

  for (let i = 0; i < dayConfigs.length; i++) {
    const cfg = dayConfigs[i];
    await prisma.tripDay.create({
      data: {
        tripId: trip.id,
        date: new Date(`${cfg.date}T00:00:00.000Z`),
        dayNumber: i + 1,
        destinationId: cfg.destinationId,
        notes: cfg.notes,
      },
    });
  }

  const jdFamily = await prisma.family.create({
    data: {
      tripId: trip.id,
      name: "Deshpande Family",
      code: "JD",
      description: "4 members — Jitendra Deshpande",
      sortOrder: 1,
      allowMemberExport: true,
    },
  });
  const klFamily = await prisma.family.create({
    data: {
      tripId: trip.id,
      name: "Lokhande Family",
      code: "KL",
      description: "3 members — Kishor Lokhande",
      sortOrder: 2,
      allowMemberExport: true,
    },
  });
  const asFamily = await prisma.family.create({
    data: {
      tripId: trip.id,
      name: "Shikhare Family",
      code: "AS",
      description: "3 members — Ajay Shikhare",
      sortOrder: 3,
      allowMemberExport: true,
    },
  });

  const memberConfigs = [
    { familyId: jdFamily.id, name: "Jitendra Deshpande", email: "jitendra@gmail.com", isAdmin: true, sortOrder: 1, avatarColor: "#0f4c3a" },
    { familyId: jdFamily.id, name: "Deshpande Member 2", email: null, isAdmin: false, sortOrder: 2, avatarColor: "#15803d" },
    { familyId: jdFamily.id, name: "Deshpande Member 3", email: null, isAdmin: false, sortOrder: 3, avatarColor: "#16a34a" },
    { familyId: jdFamily.id, name: "Deshpande Member 4", email: null, isAdmin: false, sortOrder: 4, avatarColor: "#22c55e" },
    { familyId: klFamily.id, name: "Kishor Lokhande", email: "kishor@gmail.com", isAdmin: true, sortOrder: 5, avatarColor: "#0369a1" },
    { familyId: klFamily.id, name: "Lokhande Member 2", email: null, isAdmin: false, sortOrder: 6, avatarColor: "#0284c7" },
    { familyId: klFamily.id, name: "Lokhande Member 3", email: null, isAdmin: false, sortOrder: 7, avatarColor: "#38bdf8" },
    { familyId: asFamily.id, name: "Ajay Shikhare", email: "ajay@gmail.com", isAdmin: true, sortOrder: 8, avatarColor: "#7c3aed" },
    { familyId: asFamily.id, name: "Shikhare Member 2", email: null, isAdmin: false, sortOrder: 9, avatarColor: "#8b5cf6" },
    { familyId: asFamily.id, name: "Shikhare Member 3", email: null, isAdmin: false, sortOrder: 10, avatarColor: "#a78bfa" },
  ];

  const members = [];
  for (const mc of memberConfigs) {
    members.push(
      await prisma.member.create({
        data: { tripId: trip.id, ...mc },
      })
    );
  }

  const jdMembers = members.filter((m) => m.familyId === jdFamily.id);
  const klMembers = members.filter((m) => m.familyId === klFamily.id);
  const asMembers = members.filter((m) => m.familyId === asFamily.id);

  const jitendraHash = await bcrypt.hash("jitendra123", 10);
  const kishorHash = await bcrypt.hash("kishor123", 10);
  const ajayHash = await bcrypt.hash("ajay123", 10);

  const jitendraUser = await prisma.user.create({
    data: {
      memberId: jdMembers[0].id,
      email: "jitendra@gmail.com",
      name: "Jitendra Deshpande",
      passwordHash: jitendraHash,
      role: UserRole.ADMIN,
    },
  });
  const kishorUser = await prisma.user.create({
    data: {
      memberId: klMembers[0].id,
      email: "kishor@gmail.com",
      name: "Kishor Lokhande",
      passwordHash: kishorHash,
      role: UserRole.ADMIN,
    },
  });
  const ajayUser = await prisma.user.create({
    data: {
      memberId: asMembers[0].id,
      email: "ajay@gmail.com",
      name: "Ajay Shikhare",
      passwordHash: ajayHash,
      role: UserRole.ADMIN,
    },
  });

  const categoryMap: Record<string, { id: string; subIds: Record<string, string> }> = {};
  for (const cat of PREDEFINED_CATEGORIES) {
    const createdCat = await prisma.category.create({
      data: {
        tripId: trip.id,
        name: cat.name,
        slug: cat.slug,
        icon: cat.icon,
        color: cat.color,
        isSystem: true,
        sortOrder: cat.sortOrder,
      },
    });

    const subIds: Record<string, string> = {};
    for (let sIdx = 0; sIdx < cat.subcategories.length; sIdx++) {
      const subName = cat.subcategories[sIdx];
      const createdSub = await prisma.subcategory.create({
        data: {
          categoryId: createdCat.id,
          name: subName,
          slug: slugify(subName),
          sortOrder: sIdx + 1,
        },
      });
      subIds[subName] = createdSub.id;
    }
    categoryMap[cat.slug] = { id: createdCat.id, subIds };
  }

  await prisma.budget.create({
    data: {
      tripId: trip.id,
      categoryId: categoryMap.accommodation.id,
      allocatedAmountPaise: rupeesToPaise(174958),
      alertThresholdPct: 80,
      notes: "MakeMyTrip hotel ₹1,25,970 + Ooty hotel ₹32,988 + Tirupati hotel ₹16,000",
    },
  });
  await prisma.budget.create({
    data: {
      tripId: trip.id,
      categoryId: categoryMap.transportation.id,
      allocatedAmountPaise: rupeesToPaise(213581),
      alertThresholdPct: 80,
      notes: "Tempo ₹85,030 + Flight ₹1,20,650 + Train ₹7,901",
    },
  });

  const hotelAmount = rupeesToPaise(125970);
  const ootyHotelAmount = rupeesToPaise(32988);
  const tempoAmount = rupeesToPaise(85030);
  const flightAmount = rupeesToPaise(120650);
  const trainAmount = rupeesToPaise(7901);
  const tirupatiHotelAmount = rupeesToPaise(16000);

  const expenses = [
    {
      title: "MakeMyTrip Hotel",
      amountPaise: hotelAmount,
      expenseDate: new Date("2026-11-19T00:00:00.000Z"),
      destinationId: tirupati.id,
      categoryId: categoryMap.accommodation.id,
      subcategoryId: categoryMap.accommodation.subIds["Hotel"],
      sharingType: SharingType.CUSTOM_SPLIT,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "MakeMyTrip",
      paidByUserId: ajayUser.id,
      notes:
        "Total ₹1,25,970. Paid ₹4,350 on 19 Nov. Remaining ₹1,21,620. Split by room: JD 2 rooms, KL 1 room, AS 1 room. AS contributed ₹82,988 on 19 Nov.",
      splits: hotelRoomSplits(hotelAmount, jdMembers, klMembers, asMembers),
    },
    {
      title: "Ooty Hotel",
      amountPaise: ootyHotelAmount,
      expenseDate: new Date("2026-11-21T00:00:00.000Z"),
      destinationId: ooty.id,
      categoryId: categoryMap.accommodation.id,
      subcategoryId: categoryMap.accommodation.subIds["Hotel"],
      sharingType: SharingType.CUSTOM_SPLIT,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "MakeMyTrip",
      paidByUserId: jitendraUser.id,
      notes:
        "Total ₹32,988 paid in full on 21 Nov. Split by room: JD 2 rooms, KL 1 room, AS 1 room. JD contributed ₹50,000 on 21 Nov.",
      splits: hotelRoomSplits(ootyHotelAmount, jdMembers, klMembers, asMembers),
    },
    {
      title: "Tempo",
      amountPaise: tempoAmount,
      expenseDate: new Date("2026-11-21T00:00:00.000Z"),
      destinationId: tirupati.id,
      categoryId: categoryMap.transportation.id,
      subcategoryId: categoryMap.transportation.subIds["Tempo"],
      sharingType: SharingType.ALL_MEMBERS,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "MakeMyTrip",
      paidByUserId: jitendraUser.id,
      notes: "Total ₹85,030. Paid ₹25,000 on 21 Nov. Remaining ₹60,030. Split equally across 10 travellers.",
      splits: members.map((m, idx) => ({
        memberId: m.id,
        familyId: m.familyId,
        allocatedAmountPaise: allocateEvenlyPaise(tempoAmount, members.length)[idx],
      })),
    },
    {
      title: "Flight",
      amountPaise: flightAmount,
      expenseDate: new Date("2026-11-20T00:00:00.000Z"),
      destinationId: tirupati.id,
      categoryId: categoryMap.transportation.id,
      subcategoryId: categoryMap.transportation.subIds["Flight"],
      sharingType: SharingType.ALL_MEMBERS,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "MakeMyTrip",
      paidByUserId: ajayUser.id,
      notes:
        "Total ₹1,20,650 paid in full: ₹90,000 on 20 Nov and ₹30,650 on 25 Nov. Split equally across 10 travellers.",
      splits: members.map((m, idx) => ({
        memberId: m.id,
        familyId: m.familyId,
        allocatedAmountPaise: allocateEvenlyPaise(flightAmount, members.length)[idx],
      })),
    },
    {
      title: "Train booking",
      amountPaise: trainAmount,
      expenseDate: new Date("2026-11-22T00:00:00.000Z"),
      destinationId: tirupati.id,
      categoryId: categoryMap.transportation.id,
      subcategoryId: categoryMap.transportation.subIds["Train"],
      sharingType: SharingType.ALL_MEMBERS,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "Train booking",
      paidByUserId: kishorUser.id,
      notes: "₹7,901 paid in full on 22 Nov by Kishor Lokhande. Split equally across 10 travellers.",
      splits: members.map((m, idx) => ({
        memberId: m.id,
        familyId: m.familyId,
        allocatedAmountPaise: allocateEvenlyPaise(trainAmount, members.length)[idx],
      })),
    },
    {
      title: "Tirupati Hotel",
      amountPaise: tirupatiHotelAmount,
      expenseDate: new Date("2026-12-06T00:00:00.000Z"),
      destinationId: tirupati.id,
      categoryId: categoryMap.accommodation.id,
      subcategoryId: categoryMap.accommodation.subIds["Hotel"],
      sharingType: SharingType.ALL_MEMBERS,
      paymentMode: PaymentMode.ONLINE_TRANSFER,
      vendorName: "Tirupati Hotel",
      paidByUserId: kishorUser.id,
      notes:
        "Total ₹16,000. Advance ₹2,000 paid on 06 Dec by Kishor Lokhande. Remaining ₹14,000. Split equally across 10 travellers.",
      splits: members.map((m, idx) => ({
        memberId: m.id,
        familyId: m.familyId,
        allocatedAmountPaise: allocateEvenlyPaise(tirupatiHotelAmount, members.length)[idx],
      })),
    },
  ];

  for (const exp of expenses) {
    const splitSum = exp.splits.reduce((sum, split) => sum + split.allocatedAmountPaise, 0);
    if (splitSum !== exp.amountPaise) {
      throw new Error(`Split mismatch for ${exp.title}: ${splitSum} !== ${exp.amountPaise}`);
    }

    const created = await prisma.expense.create({
      data: {
        tripId: trip.id,
        title: exp.title,
        amountPaise: exp.amountPaise,
        expenseDate: exp.expenseDate,
        destinationId: exp.destinationId,
        categoryId: exp.categoryId,
        subcategoryId: exp.subcategoryId,
        sharingType: exp.sharingType,
        paymentMode: exp.paymentMode,
        vendorName: exp.vendorName,
        notes: exp.notes,
        paidByUserId: exp.paidByUserId,
        createdBy: exp.paidByUserId,
        splits: { create: exp.splits },
      },
    });

    const actor =
      exp.paidByUserId === jitendraUser.id
        ? jitendraUser
        : exp.paidByUserId === kishorUser.id
          ? kishorUser
          : ajayUser;

    await prisma.activityLog.create({
      data: {
        tripId: trip.id,
        userId: actor.id,
        actorName: actor.name,
        action: "CREATE_EXPENSE",
        entityType: "Expense",
        entityId: created.id,
        details: { title: created.title, amountPaise: created.amountPaise },
      },
    });
  }

  const familyTotals = {
    JD: 0,
    KL: 0,
    AS: 0,
  };
  const allSplits = await prisma.expenseSplit.findMany();
  for (const split of allSplits) {
    if (split.familyId === jdFamily.id) familyTotals.JD += split.allocatedAmountPaise;
    if (split.familyId === klFamily.id) familyTotals.KL += split.allocatedAmountPaise;
    if (split.familyId === asFamily.id) familyTotals.AS += split.allocatedAmountPaise;
  }

  console.log("Seed completed successfully!");
  console.log("Family shares (paise):", familyTotals);
  console.log("Expense logins:");
  console.log("  jitendra@gmail.com / jitendra123");
  console.log("  kishor@gmail.com / kishor123");
  console.log("  ajay@gmail.com / ajay123");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
