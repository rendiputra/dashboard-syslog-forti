package postgres

import (
	"context"
	"fmt"
)

// fakeStore adalah implementasi in-memory UserStore untuk unit test.
type fakeStore struct {
	users map[string]User
	next  int64
}

func (f *fakeStore) GetUserByUsername(_ context.Context, username string) (*User, error) {
	u, ok := f.users[username]
	if !ok {
		return nil, ErrNotFound
	}
	return &u, nil
}

func (f *fakeStore) CreateUser(_ context.Context, u *User) error {
	if _, exists := f.users[u.Username]; exists {
		return fmt.Errorf("duplicate username %s", u.Username)
	}
	f.next++
	u.ID = f.next
	f.users[u.Username] = *u
	return nil
}

func (f *fakeStore) UpdateUser(_ context.Context, u *User) error {
	old, ok := f.users[u.Username]
	if !ok {
		return ErrNotFound
	}
	old.Role = u.Role
	old.DisplayName = u.DisplayName
	old.IsActive = u.IsActive
	f.users[u.Username] = old
	return nil
}

func (f *fakeStore) DeleteUser(_ context.Context, id int64) error {
	for name, u := range f.users {
		if u.ID == id {
			delete(f.users, name)
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) ListUsers(_ context.Context) ([]User, error) {
	out := make([]User, 0, len(f.users))
	for _, u := range f.users {
		out = append(out, u)
	}
	return out, nil
}

func (f *fakeStore) CountUsers(_ context.Context) (int64, error) {
	return int64(len(f.users)), nil
}
