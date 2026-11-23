/* * */

import { SERVERDB } from '@carrismetropolitana/api-services/SERVERDB';
import { SERVERDB_KEYS } from '@carrismetropolitana/api-settings';
import { type CachedResource } from '@carrismetropolitana/api-types/common';
import LOGGER from '@helperkits/logger';
import TIMETRACKER from '@helperkits/timer';
import { labDb } from '@tmlmobilidade/go-interfaces-labdb';
import { Dates } from '@tmlmobilidade/go-utils-dates';

/* * */

const VALID_APEX_VALIDATION_STATUSES = [0, 4, 5, 6];

const VALID_APEX_VALIDATION_STATUSES_SQL = VALID_APEX_VALIDATION_STATUSES
	.map(String)
	.map(status => `'${status}'`)
	.join(', ');

/* * */

interface VideowallValidations {

	// For Area 1
	_41_last_week_valid_count: number
	_41_today_valid_count: number

	// For Area 2
	_42_last_week_valid_count: number
	_42_today_valid_count: number

	// For Area 3
	_43_last_week_valid_count: number
	_43_today_valid_count: number

	// For Area 4
	_44_last_week_valid_count: number
	_44_today_valid_count: number

	// For the whole CM
	_cm_last_week_valid_count: number
	_cm_today_valid_count: number
	_cm_total_valid_count: number

	//
}

/* * */

export const videowallValidations = async () => {
	//

	LOGGER.title(`Videowall - Validations`);
	const globalTimer = new TIMETRACKER();

	//
	// Setup the timestamp boundary
	// This takes in consideration the current time, as we want to compare today so far with the previous day so far, also.
	// For example, today is monday 10h49. We want to compare the number of validations until 10h49 of today with the number of validations until 10h49 of last monday.

	const now = Dates.now('Europe/Lisbon');
	const currentOperationalDate = now.operational_date_int;
	const currentYearStartOperationalDate = Number(`${now.calendar_date.slice(0, 4)}0101`);

	const currentOperationalDateAsUnixTimestamp = Dates
		.fromOperationalDateInt(currentOperationalDate, 'Europe/Lisbon')
		.startOf('day')
		.set({ hour: 4 })
		.unix_milliseconds;

	const currentOperationalDateAsUnixTimestampEnd = now.unix_milliseconds;

	const previousOperationalDate = now
		.minus({ days: 7 })
		.operational_date_int;

	const previousOperationalDateAsUnixTimestamp = Dates
		.fromOperationalDateInt(previousOperationalDate, 'Europe/Lisbon')
		.startOf('day')
		.set({ hour: 4 })
		.unix_milliseconds;

	// Rebase last week's wall time in Lisbon so DST changes don't shift the cutoff.
	const previousUntilNowAsUnixTimestamp = now
		.minus({ days: 7 })
		.setZone('Europe/Lisbon', 'rebase_utc')
		.unix_milliseconds;

	//
	// Setup the response JSON object

	const responseResult = {

		// For Area 1
		_41_last_week_valid_count: -1,
		_41_today_valid_count: -1,

		// For Area 2
		_42_last_week_valid_count: -1,
		_42_today_valid_count: -1,

		// For Area 3
		_43_last_week_valid_count: -1,
		_43_today_valid_count: -1,

		// For Area 4
		_44_last_week_valid_count: -1,
		_44_today_valid_count: -1,

		// For the whole CM
		_cm_last_week_valid_count: -1,
		_cm_today_valid_count: -1,
		_cm_total_valid_count: -1,

	};

	//
	// Perform database searches

	try {
		const query = `
			SELECT
				toFloat64(countIf(
					agency_id = 'LA77N'
					AND created_at >= ${currentOperationalDateAsUnixTimestamp}
					AND created_at <= ${currentOperationalDateAsUnixTimestampEnd}
				)) AS _41_today_valid_count,

				toFloat64(countIf(
					agency_id = 'LA77N'
					AND created_at >= ${previousOperationalDateAsUnixTimestamp}
					AND created_at <= ${previousUntilNowAsUnixTimestamp}
				)) AS _41_last_week_valid_count,

				toFloat64(countIf(
					agency_id = 'BNA17'
					AND created_at >= ${currentOperationalDateAsUnixTimestamp}
					AND created_at <= ${currentOperationalDateAsUnixTimestampEnd}
				)) AS _42_today_valid_count,

				toFloat64(countIf(
					agency_id = 'BNA17'
					AND created_at >= ${previousOperationalDateAsUnixTimestamp}
					AND created_at <= ${previousUntilNowAsUnixTimestamp}
				)) AS _42_last_week_valid_count,

				toFloat64(countIf(
					agency_id = 'YA15B'
					AND created_at >= ${currentOperationalDateAsUnixTimestamp}
					AND created_at <= ${currentOperationalDateAsUnixTimestampEnd}
				)) AS _43_today_valid_count,

				toFloat64(countIf(
					agency_id = 'YA15B'
					AND created_at >= ${previousOperationalDateAsUnixTimestamp}
					AND created_at <= ${previousUntilNowAsUnixTimestamp}
				)) AS _43_last_week_valid_count,

				toFloat64(countIf(
					agency_id = 'A2L1N'
					AND created_at >= ${currentOperationalDateAsUnixTimestamp}
					AND created_at <= ${currentOperationalDateAsUnixTimestampEnd}
				)) AS _44_today_valid_count,

				toFloat64(countIf(
					agency_id = 'A2L1N'
					AND created_at >= ${previousOperationalDateAsUnixTimestamp}
					AND created_at <= ${previousUntilNowAsUnixTimestamp}
				)) AS _44_last_week_valid_count,

				toFloat64(countIf(
					agency_id IN ('LA77N', 'BNA17', 'YA15B', 'A2L1N')
					AND created_at >= ${currentOperationalDateAsUnixTimestamp}
					AND created_at <= ${currentOperationalDateAsUnixTimestampEnd}
				)) AS _cm_today_valid_count,

				toFloat64(countIf(
					agency_id IN ('LA77N', 'BNA17', 'YA15B', 'A2L1N')
					AND created_at >= ${previousOperationalDateAsUnixTimestamp}
					AND created_at <= ${previousUntilNowAsUnixTimestamp}
				)) AS _cm_last_week_valid_count,

				toFloat64(countIf(operational_date >= ${currentYearStartOperationalDate})) AS _cm_total_valid_count

			FROM (
				SELECT agency_id, created_at, operational_date
				FROM simplified_apex.validations FINAL
				WHERE validation_status IN (${VALID_APEX_VALIDATION_STATUSES_SQL})

				UNION ALL

				SELECT agency_id, created_at, operational_date
				FROM simplified_apex.banking_taps FINAL
				WHERE is_ok = true
			)

			WHERE
				agency_id IN ('LA77N', 'BNA17', 'YA15B', 'A2L1N')
				AND operational_date >= ${Math.min(currentYearStartOperationalDate, previousOperationalDate)}
				AND created_at <= ${currentOperationalDateAsUnixTimestampEnd};
		`;

		const queryResult = await labDb.queryFromString<VideowallValidations>(query);

		if (!queryResult[0]) throw new Error('No videowall validation counts returned.');
		Object.assign(responseResult, queryResult[0]);

		if (Object.values(responseResult).some(count => !Number.isSafeInteger(count) || count < 0)) {
			throw new Error('Invalid videowall validation counts.');
		}
	}
	catch (err) {
		console.log(err);
		return;
	}

	//
	// Save items to the database

	const chacheableResource: CachedResource<typeof responseResult> = {
		data: responseResult,
		timestamp_resource: now.unix_milliseconds,
	};

	await SERVERDB.set(SERVERDB_KEYS.METRICS.VIDEOWALL.VALIDATIONS, JSON.stringify(chacheableResource));

	LOGGER.success(`Done updating items to ${SERVERDB_KEYS.METRICS.VIDEOWALL.VALIDATIONS} (${globalTimer.get()}).`);

	//
};
