package com.citypulse.votes;

import com.citypulse.incidents.IncidentStatus;

public record VoteResponse(long votes, IncidentStatus status) {
}
