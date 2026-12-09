"""Build 3 linked hotel datasets from raw Hotel Booking Demand data.

Outputs (data/):
  bookings.csv          one row per reservation   (key: booking_id; FK: property_id, month)
  daily_operations.csv  one row per property/day  (key: property_id+date; aggregated from bookings)
  usali_pnl_monthly.csv one row per property/month(key: property_id+month; aggregated from daily_operations)

Revenue comes from real ADR/stay data. F&B/other revenue and all costs are
ASSUMPTIONS (USALI-style ratios), clearly synthetic.
"""
import pandas as pd, numpy as np
from pathlib import Path

D = Path(__file__).parent / "data"
raw = D / "raw" / "hotel_bookings_raw.csv"
b = pd.read_csv(raw)

MONTHS = {m: i for i, m in enumerate(["January","February","March","April","May","June","July","August",
          "September","October","November","December"], 1)}
b["property_id"] = b.hotel.map({"Resort Hotel": "RESORT", "City Hotel": "CITY"})
b["arrival_date"] = pd.to_datetime(dict(year=b.arrival_date_year, month=b.arrival_date_month.map(MONTHS),
                                        day=b.arrival_date_day_of_month))
b["nights"] = b.stays_in_weekend_nights + b.stays_in_week_nights
b["departure_date"] = b.arrival_date + pd.to_timedelta(b.nights, unit="D")
b["booking_id"] = ["BK%06d" % i for i in range(1, len(b) + 1)]
b["booking_date"] = b.arrival_date - pd.to_timedelta(b.lead_time, unit="D")
b["guests"] = b.adults + b.children.fillna(0) + b.babies
b["adr"] = b.adr.clip(lower=0, upper=b.adr.quantile(0.999))  # drop negative/outlier ADR
b["is_stay"] = (b.reservation_status == "Check-Out") & (b.nights > 0)

# --- revenue assumptions (per guest per night) ---
MEAL = {"BB": 12.0, "HB": 28.0, "FB": 40.0, "SC": 0.0, "Undefined": 0.0}
ala_carte = {"RESORT": 9.0, "CITY": 6.0}          # non-package F&B spend / guest-night
other_pg = {"RESORT": 7.0, "CITY": 2.5}           # spa, parking, activities / guest-night
b["fb_per_night"] = (b.meal.map(MEAL) + b.property_id.map(ala_carte)) * b.guests
b["other_per_night"] = b.property_id.map(other_pg) * b.guests + b.required_car_parking_spaces * 8.0
b["room_revenue"] = np.where(b.is_stay, b.adr * b.nights, 0.0).round(2)
b["fb_revenue"] = np.where(b.is_stay, b.fb_per_night * b.nights, 0.0).round(2)
b["other_revenue"] = np.where(b.is_stay, b.other_per_night * b.nights, 0.0).round(2)
# non-refundable deposit cancellations / no-shows keep first night as rooms revenue
fee = b.reservation_status.isin(["Canceled", "No-Show"]) & (b.deposit_type == "Non Refund") & (b.nights > 0)
b["cancellation_fee_revenue"] = np.where(fee, b.adr, 0.0).round(2)
b["total_revenue"] = (b.room_revenue + b.fb_revenue + b.other_revenue + b.cancellation_fee_revenue).round(2)
b["month"] = b.arrival_date.dt.strftime("%Y-%m")

cols = ["booking_id", "property_id", "booking_date", "arrival_date", "departure_date", "month", "nights", "guests",
        "adults", "children", "babies", "lead_time", "meal", "country", "market_segment", "distribution_channel",
        "customer_type", "deposit_type", "is_repeated_guest", "reserved_room_type", "assigned_room_type",
        "booking_changes", "is_canceled", "reservation_status", "reservation_status_date", "adr",
        "required_car_parking_spaces", "total_of_special_requests", "room_revenue", "fb_revenue",
        "other_revenue", "cancellation_fee_revenue", "total_revenue"]
b[cols].to_csv(D / "bookings.csv", index=False, date_format="%Y-%m-%d")

# --- daily operations: expand realised stays into room-nights ---
s = b[b.is_stay].copy()
rn = s.loc[s.index.repeat(s.nights)].copy()
rn["date"] = rn.arrival_date + pd.to_timedelta(rn.groupby(level=0).cumcount(), unit="D")
rn["room_rev_n"] = rn.adr
rn["fb_rev_n"] = rn.fb_per_night
rn["oth_rev_n"] = rn.other_per_night
g = rn.groupby(["property_id", "date"]).agg(rooms_sold=("booking_id", "size"), room_revenue=("room_rev_n", "sum"),
        fb_revenue=("fb_rev_n", "sum"), other_revenue=("oth_rev_n", "sum"), guests_in_house=("guests", "sum"))
idx = pd.MultiIndex.from_product([["CITY", "RESORT"], pd.date_range(rn.date.min(), rn.date.max())],
                                 names=["property_id", "date"])
ops = g.reindex(idx, fill_value=0).reset_index()
ops = ops[ops.date <= b.arrival_date.max() + pd.Timedelta(days=30)]
# inventory sized so peak occupancy ~95%
inv = (ops.groupby("property_id").rooms_sold.max() / 0.95).apply(np.ceil).astype(int)
ops["rooms_available"] = ops.property_id.map(inv)
ev = lambda col, dt: b.groupby(["property_id", dt]).apply(col, include_groups=False)
arr = b[b.is_stay].groupby(["property_id", "arrival_date"]).size().rename("arrivals")
dep = b[b.is_stay].groupby(["property_id", "departure_date"]).size().rename("departures")
can = b[b.reservation_status == "Canceled"].groupby(["property_id", "arrival_date"]).size().rename("cancellations")
nos = b[b.reservation_status == "No-Show"].groupby(["property_id", "arrival_date"]).size().rename("no_shows")
fees = b.groupby(["property_id", "arrival_date"]).cancellation_fee_revenue.sum().rename("cancellation_fee_revenue")
bk = b.groupby(["property_id", "booking_date"]).size().rename("new_bookings")
for ser, dcol in [(arr, "date"), (dep, "date"), (can, "date"), (nos, "date"), (fees, "date"), (bk, "date")]:
    ser.index = ser.index.set_names(["property_id", "date"])
    ops = ops.merge(ser.reset_index(), on=["property_id", "date"], how="left")
for c in ["arrivals", "departures", "cancellations", "no_shows", "cancellation_fee_revenue", "new_bookings"]:
    ops[c] = ops[c].fillna(0)
ops["month"] = ops.date.dt.strftime("%Y-%m")
ops["occupancy"] = (ops.rooms_sold / ops.rooms_available).round(4)
ops["adr"] = (ops.room_revenue / ops.rooms_sold.replace(0, np.nan)).round(2)
ops["revpar"] = (ops.room_revenue / ops.rooms_available).round(2)
ops["total_revenue"] = ops[["room_revenue", "fb_revenue", "other_revenue", "cancellation_fee_revenue"]].sum(axis=1)
for c in ["room_revenue", "fb_revenue", "other_revenue", "cancellation_fee_revenue", "total_revenue"]:
    ops[c] = ops[c].round(2)
ops = ops[["property_id", "date", "month", "rooms_available", "rooms_sold", "occupancy", "guests_in_house", "arrivals",
           "departures", "new_bookings", "cancellations", "no_shows", "room_revenue", "fb_revenue", "other_revenue",
           "cancellation_fee_revenue", "total_revenue", "adr", "revpar"]]
ops.to_csv(D / "daily_operations.csv", index=False, date_format="%Y-%m-%d")

# --- USALI monthly P&L (aggregated from daily_operations) ---
m = ops.groupby(["property_id", "month"]).agg(
    days=("date", "size"), rooms_available=("rooms_available", "sum"), rooms_sold=("rooms_sold", "sum"),
    rooms_rev=("room_revenue", "sum"), fb_rev=("fb_revenue", "sum"), other_rev=("other_revenue", "sum"),
    fee_rev=("cancellation_fee_revenue", "sum"), guests=("guests_in_house", "sum"),
    bookings_count=("new_bookings", "sum")).reset_index()
p = pd.DataFrame({"property_id": m.property_id, "month": m.month, "days": m.days,
                  "rooms_available": m.rooms_available, "rooms_sold": m.rooms_sold})
p["occupancy"] = (m.rooms_sold / m.rooms_available).round(4)
p["adr"] = (m.rooms_rev / m.rooms_sold.replace(0, np.nan)).round(2)
p["revpar"] = (m.rooms_rev / m.rooms_available).round(2)
# Operated revenue
p["rev_rooms"] = (m.rooms_rev + m.fee_rev).round(2)
p["rev_fb"] = m.fb_rev.round(2)
p["rev_other_operated"] = m.other_rev.round(2)
p["total_revenue"] = p[["rev_rooms", "rev_fb", "rev_other_operated"]].sum(axis=1)
# Departmental expenses (assumptions)
rooms_cost_per_occ = {"RESORT": 24.0, "CITY": 20.0}   # housekeeping, amenities, laundry per occupied room
p["exp_rooms_payroll"] = (m.rooms_sold * m.property_id.map(rooms_cost_per_occ) * 0.55 + m.days * m.property_id.map({"RESORT": 1400, "CITY": 2600})).round(2)
p["exp_rooms_other"] = (m.rooms_sold * m.property_id.map(rooms_cost_per_occ) * 0.45 + p.rev_rooms * 0.12).round(2)  # incl. OTA commissions
p["exp_fb_cost_of_sales"] = (p.rev_fb * 0.30).round(2)
p["exp_fb_payroll_other"] = (p.rev_fb * 0.45 + m.days * m.property_id.map({"RESORT": 700, "CITY": 900})).round(2)
p["exp_other_operated"] = (p.rev_other_operated * 0.55).round(2)
p["total_departmental_expenses"] = p[["exp_rooms_payroll", "exp_rooms_other", "exp_fb_cost_of_sales",
                                      "exp_fb_payroll_other", "exp_other_operated"]].sum(axis=1)
p["total_departmental_profit"] = p.total_revenue - p.total_departmental_expenses
# Undistributed operating expenses
p["exp_admin_general"] = (p.total_revenue * 0.075 + m.days * 500).round(2)
p["exp_it_telecom"] = (p.total_revenue * 0.012).round(2)
p["exp_sales_marketing"] = (p.total_revenue * 0.050 + m.bookings_count * 1.5).round(2)
p["exp_property_ops_maint"] = (p.total_revenue * 0.040 + m.days * 300).round(2)
p["exp_utilities"] = (p.total_revenue * 0.030 + m.days * 250).round(2)
p["total_undistributed_expenses"] = p[["exp_admin_general", "exp_it_telecom", "exp_sales_marketing",
                                       "exp_property_ops_maint", "exp_utilities"]].sum(axis=1)
p["gop"] = p.total_departmental_profit - p.total_undistributed_expenses
p["mgmt_fee"] = (p.total_revenue * 0.03).round(2)
p["income_before_fixed_charges"] = p.gop - p.mgmt_fee
p["fixed_property_taxes"] = (m.days * m.property_id.map({"RESORT": 1100, "CITY": 1700})).round(2)
p["fixed_insurance"] = (m.days * m.property_id.map({"RESORT": 450, "CITY": 650})).round(2)
p["ebitda"] = p.income_before_fixed_charges - p.fixed_property_taxes - p.fixed_insurance
p["ffe_reserve"] = (p.total_revenue * 0.04).round(2)
p["net_operating_income"] = p.ebitda - p.ffe_reserve
p["gop_margin"] = (p.gop / p.total_revenue).round(4)
p["goppar"] = (p.gop / m.rooms_available).round(2)
p["trevpar"] = (p.total_revenue / m.rooms_available).round(2)
num = p.select_dtypes("float").columns.difference(["occupancy", "adr", "revpar", "gop_margin", "goppar", "trevpar"])
p[num] = p[num].round(2)
p.to_csv(D / "usali_pnl_monthly.csv", index=False)

# --- integrity checks ---
chk = ops.groupby("property_id").total_revenue.sum().sum() - p.total_revenue.sum()
assert abs(chk) < 5, chk
assert abs(ops.room_revenue.sum() + ops.cancellation_fee_revenue.sum() - b.room_revenue.sum() - b.cancellation_fee_revenue.sum()) < 5
print("ok", len(b), len(ops), len(p), "inventory", inv.to_dict())
