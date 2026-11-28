import React from 'react';

export function PaginationBar({ page, totalPages, hasNext, hasPrevious, totalCount, onPageChange }) {
    if (!hasNext && !hasPrevious && page <= 1) return null;

    return (
        <div
            style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '1.25rem',
                padding: '0.75rem 1rem',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                fontSize: '0.85rem',
                gap: '1rem',
                flexWrap: 'wrap',
            }}
        >
            <span>
                Page <strong>{page}</strong>{totalPages > 1 ? ` of ${totalPages}` : ''}
                {typeof totalCount === 'number' ? ` (${totalCount} total)` : ''}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                    type="button"
                    disabled={!hasPrevious && page <= 1}
                    onClick={() => onPageChange(Math.max(1, page - 1))}
                    style={{
                        padding: '6px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.05)',
                        color: 'white',
                        cursor: (!hasPrevious && page <= 1) ? 'not-allowed' : 'pointer',
                        opacity: (!hasPrevious && page <= 1) ? 0.4 : 1,
                    }}
                >
                    Previous
                </button>
                <button
                    type="button"
                    disabled={!hasNext}
                    onClick={() => onPageChange(page + 1)}
                    style={{
                        padding: '6px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(99, 102, 241, 0.25)',
                        color: 'white',
                        cursor: !hasNext ? 'not-allowed' : 'pointer',
                        opacity: !hasNext ? 0.4 : 1,
                    }}
                >
                    Next
                </button>
            </div>
        </div>
    );
}
